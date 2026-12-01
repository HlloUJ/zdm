package db.migration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.cfg.JsonNodeFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** One-time cutover. The migration connection owns both transactions and all session settings. */
public class V177__rekey_catalog_records extends BaseJavaMigration {
  private static final String MAP = "catalog_id_migration";
  private static final List<String> TABLES = List.of("finished_products", "accessory_products",
      "store_services", "finished_product_variants", "accessory_product_variants");
  private static final ObjectMapper JSON = JsonMapper.builder()
      .enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS)
      .disable(JsonNodeFeature.STRIP_TRAILING_BIGDECIMAL_ZEROES).build();
  private record Reference(String table, String column, int type, String condition) {}
  private record Snapshot(String table, String column, int type, boolean store) {}

  @Override public boolean canExecuteInTransaction() { return false; }

  @Override public void migrate(Context context) throws Exception {
    Connection connection = context.getConnection();
    boolean auto = connection.getAutoCommit();
    int isolation = connection.getTransactionIsolation();
    var jdbc = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
    connection.setTransactionIsolation(Connection.TRANSACTION_SERIALIZABLE);
    connection.setAutoCommit(false);
    try {
      boolean bundles = count(jdbc, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='store_bundle_members'") == 1;
      var references = references(bundles);
      if (count(jdbc, "SELECT COUNT(*) FROM " + MAP + " WHERE applied") > 0) {
        if (count(jdbc, "SELECT COUNT(*) FROM " + MAP + " WHERE NOT applied") != 0)
          throw new SQLException("商品换号完成标记不一致");
        connection.commit();
        return;
      }
      var reserved = new HashSet<Long>();
      for (var ref : references) {
        jdbc.query("SELECT DISTINCT t." + ref.column + " FROM " + ref.table + " t WHERE " + ref.condition,
            (org.springframework.jdbc.core.RowCallbackHandler) row -> reserved.add(row.getLong(1)));
      }
      // A deleted SKU may still be present only in a frozen view.
      for (var snapshot : snapshots()) {
        readSnapshots(jdbc, snapshot, (id, tree) -> transform(tree, snapshot, (type, old) -> {
          reserved.add(old);
          return old;
        }));
      }
      var mapped = new HashMap<Integer, Map<Long, Long>>();
      jdbc.query("SELECT type_code,old_id,new_id FROM " + MAP, (org.springframework.jdbc.core.RowCallbackHandler) row -> {
        mapped.computeIfAbsent(row.getInt(1), key -> new HashMap<>()).put(row.getLong(2), row.getLong(3));
        if (!reserved.add(row.getLong(3))) throw new SQLException("已分配的新号被历史记录占用");
      });
      for (int i = 0; i < TABLES.size(); i++) {
        allocate(jdbc, i + 1, TABLES.get(i), mapped.computeIfAbsent(i + 1, key -> new HashMap<>()), reserved);
      }
      connection.commit(); // Persist the exact mapping before any business data is changed.

      // These reads lock the source ranges until commit. A concurrent legacy writer in the
      // gap between transactions is detected before changing any row.
      for (int i = 0; i < TABLES.size(); i++) {
        String table = TABLES.get(i);
        int type = i + 1;
        long size = count(jdbc, "SELECT COUNT(*) FROM " + table);
        long matched = count(jdbc, "SELECT COUNT(*) FROM " + table + " t JOIN " + MAP
            + " m ON m.type_code=" + type + " AND m.old_id=t.id");
        if (size != matched || mapped.get(type).size() != matched)
          throw new SQLException("换号期间数据发生变化，请在停止相关写入后重试：" + table);
      }
      var updatedAt = new HashSet<>(jdbc.queryForList("SELECT table_name FROM information_schema.columns"
          + " WHERE table_schema=DATABASE() AND column_name='updated_at'", String.class));
      int checks = jdbc.queryForObject("SELECT @@SESSION.foreign_key_checks", Integer.class);
      if (checks != 1) throw new SQLException("换号前外键检查必须开启");
      jdbc.execute("SET SESSION foreign_key_checks=0");
      try {
        for (String table : List.of("finished_product_variants", "accessory_product_variants")) {
          String parent = table.replace("_variants", "_id");
          jdbc.update("UPDATE " + table + " t JOIN (SELECT id, ROW_NUMBER() OVER (PARTITION BY "
              + parent + " ORDER BY id) AS position_in_product FROM " + table + ") ranked ON ranked.id=t.id"
              + " SET t.sku_order=ranked.position_in_product,t.updated_at=t.updated_at");
        }
        for (var snapshot : snapshots()) {
          readSnapshots(jdbc, snapshot, (id, tree) -> {
            if (transform(tree, snapshot, (type, old) -> mapped.get(type).getOrDefault(old, old))) {
              jdbc.update("UPDATE " + snapshot.table + " SET " + snapshot.column
                  + "=?,updated_at=updated_at WHERE id=?", tree.toString(), id);
            }
          });
        }
        var signedBundles = bundles ? jdbc.queryForList("SELECT DISTINCT b.bundle_id FROM store_bundle_members b JOIN " + MAP
            + " m ON m.type_code=3 AND m.old_id=b.record_id WHERE b.member_type='service'", Long.class) : List.<Long>of();
        for (long id : signedBundles) {
          String saved = jdbc.queryForObject("SELECT member_signature FROM store_bundles WHERE id=?",String.class,id);
          if (!bundleSignature(jdbc,id).equals(saved)) throw new SQLException("套装原成员签名与实际成员不一致");
        }
        for (var ref : references) rewrite(jdbc, ref, updatedAt.contains(ref.table));
        for (long id : signedBundles) {
          jdbc.update("UPDATE store_bundles SET member_signature=? WHERE id=?",bundleSignature(jdbc,id),id);
        }
        validateForeignKeys(jdbc);
        jdbc.update("UPDATE " + MAP + " SET applied=TRUE");
        connection.commit();
      } finally {
        // Roll back before restoring checks, even on a failed validation.
        connection.rollback();
        jdbc.execute("SET SESSION foreign_key_checks=1");
      }
    } finally {
      connection.rollback();
      connection.setAutoCommit(auto);
      connection.setTransactionIsolation(isolation);
    }
  }

  private static void allocate(JdbcTemplate jdbc, int type, String table, Map<Long,Long> map, Set<Long> reserved) {
    record Source(long id, Long minute) {}
    var sources = jdbc.query("SELECT id,FLOOR(UNIX_TIMESTAMP(created_at)/60) FROM " + table + " ORDER BY id",
        (row, index) -> new Source(row.getLong(1), row.getObject(2, Long.class)));
    var full = new HashSet<Long>();
    for (var row : sources) {
      if (map.containsKey(row.id)) continue;
      boolean original = row.minute != null && row.minute > 0;
      long minute = original ? row.minute : System.currentTimeMillis() / 60000;
      while (true) {
        if (!full.contains(minute)) {
          int start = ThreadLocalRandom.current().nextInt(1000);
          Long chosen = null;
          for (int i = 0; i < 1000; i++) {
            long candidate = minute * 10000 + type * 1000 + (start + i) % 1000;
            if (reserved.add(candidate)) { chosen = candidate; break; }
          }
          if (chosen != null) {
            jdbc.update("INSERT INTO " + MAP + "(type_code,old_id,new_id,minute_source) VALUES(?,?,?,?)",
                type, row.id, chosen, original ? "original" : "migration");
            map.put(row.id, chosen);
            break;
          }
          full.add(minute);
        }
        original = false;
        minute = System.currentTimeMillis() / 60000;
        if (full.contains(minute)) {
          try { Thread.sleep(60000 - System.currentTimeMillis() % 60000); }
          catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("存量商品发号被中断", e);
          }
        }
      }
    }
  }

  private static String bundleSignature(JdbcTemplate jdbc, long bundle) throws java.security.NoSuchAlgorithmException {
    var keys = jdbc.query("SELECT member_type,record_id FROM store_bundle_members WHERE bundle_id=?",
        (row,index) -> row.getString(1) + ":" + row.getLong(2),bundle);
    keys.sort(String::compareTo);
    return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
        .digest(String.join(",",keys).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  }

  private static List<Reference> references(boolean bundles) {
    var refs = new ArrayList<Reference>();
    for (int i = 0; i < 2; i++) {
      String kind = i == 0 ? "finished" : "accessory";
      String product = kind + "_product_id";
      int type = i + 1;
      int sku = type + 3;
      for (String suffix : List.of("variants","attribute_entries","prices","guide_prices"))
        refs.add(new Reference(kind + "_product_" + suffix, product, type, "TRUE"));
      for (String suffix : List.of("prices","guide_prices"))
        refs.add(new Reference(kind + "_product_" + suffix, "sku_id", sku, "TRUE"));
      refs.add(new Reference("store_" + kind + "_sale_prices", "sku_id", sku, "TRUE"));
      refs.add(new Reference("store_" + kind + "_products", product, type, "TRUE"));
      refs.add(new Reference("store_" + kind + "_operation_logs", product, type, "TRUE"));
      refs.add(new Reference(kind + "_operation_logs", "product_id", type, "TRUE"));
      refs.add(new Reference("product_state_activity", "record_id", type, "t.kind='" + kind + "'"));
      for (String table : List.of("store_selection_items","store_selection_batch_items"))
        refs.add(new Reference(table, "product_id", type, "t.product_type='" + kind + "'"));
      String domain = kind.toUpperCase(java.util.Locale.ROOT);
      refs.add(new Reference("media_references", "business_id", type,
          "t.business_domain IN ('" + domain + "_PRODUCT','" + domain + "_OPERATIONS_INVALIDATION')"));
    }
    refs.add(new Reference("media_references", "business_id", 3, "t.business_domain='STORE_SERVICE_IMAGE'"));
    if (bundles) {
      for (int i = 0; i < 3; i++) {
        String kind = List.of("finished","accessory","service").get(i);
        refs.add(new Reference("store_bundle_members","product_id",i + 1,"t.member_type='" + kind + "'"));
      }
      refs.add(new Reference("store_bundle_members","record_id",3,"t.member_type='service'"));
    }
    for (int i = 0; i < TABLES.size(); i++) refs.add(new Reference(TABLES.get(i), "id", i + 1, "TRUE"));
    return refs;
  }

  private static void rewrite(JdbcTemplate jdbc, Reference ref, boolean timestamp) throws SQLException {
    String join = " FROM " + ref.table + " t JOIN " + MAP + " m ON m.type_code=" + ref.type
        + " AND t." + ref.column + "=m.";
    long before = count(jdbc, "SELECT COUNT(*)" + join + "old_id WHERE " + ref.condition);
    if (count(jdbc, "SELECT COUNT(*)" + join + "new_id WHERE " + ref.condition) != 0)
      throw new SQLException("新号与既有记录冲突：" + ref.table + "." + ref.column);
    jdbc.update("UPDATE " + ref.table + " t JOIN " + MAP + " m ON m.type_code=" + ref.type
        + " AND t." + ref.column + "=m.old_id SET t." + ref.column + "=m.new_id"
        + (timestamp ? ",t.updated_at=t.updated_at" : "") + " WHERE " + ref.condition);
    if (before != count(jdbc, "SELECT COUNT(*)" + join + "new_id WHERE " + ref.condition)
        || count(jdbc, "SELECT COUNT(*)" + join + "old_id WHERE " + ref.condition) != 0)
      throw new SQLException("换号数量不一致：" + ref.table + "." + ref.column);
  }

  private static long count(JdbcTemplate jdbc, String sql) {
    return jdbc.queryForObject(sql, Long.class);
  }

  /** MySQL does not retrospectively validate FKs when checks are enabled again. */
  private static void validateForeignKeys(JdbcTemplate jdbc) throws SQLException {
    record Constraint(String child, String parent, String name) {}
    var keys = new LinkedHashMap<Constraint, List<String>>();
    jdbc.query("""
        SELECT table_name, referenced_table_name, constraint_name, column_name, referenced_column_name
        FROM information_schema.key_column_usage WHERE table_schema=DATABASE()
          AND referenced_table_name IN ('finished_products','accessory_products','store_services',
              'finished_product_variants','accessory_product_variants')
        ORDER BY table_name,constraint_name,ordinal_position
        """, (org.springframework.jdbc.core.RowCallbackHandler) row -> {
          var key = new Constraint(row.getString(1), row.getString(2), row.getString(3));
          keys.computeIfAbsent(key, k -> new ArrayList<>()).add("c.`" + row.getString(4) + "`=p.`" + row.getString(5) + "`");
        });
    for (var entry : keys.entrySet()) {
      var key = entry.getKey();
      var nonNull = entry.getValue().stream().map(s -> s.substring(0, s.indexOf('=')) + " IS NOT NULL").toList();
      if (count(jdbc,"SELECT COUNT(*) FROM `" + key.child + "` c WHERE " + String.join(" AND ", nonNull)
          + " AND NOT EXISTS (SELECT 1 FROM `" + key.parent + "` p WHERE " + String.join(" AND ",entry.getValue()) + ")") != 0)
        throw new SQLException("换号后的外键无法对应：" + key.name);
    }
  }

  private static List<Snapshot> snapshots() {
    return List.of(new Snapshot("finished_products","operations_invalidated_snapshot",1,false),
        new Snapshot("accessory_products","operations_invalidated_snapshot",2,false),
        new Snapshot("store_finished_products","invalidated_snapshot",1,true),
        new Snapshot("store_accessory_products","invalidated_snapshot",2,true));
  }

  private interface SnapshotConsumer { void accept(long id, ObjectNode tree) throws SQLException; }
  private interface Identity { long map(int type, long old); }

  private static void readSnapshots(JdbcTemplate jdbc, Snapshot s, SnapshotConsumer consumer) {
    jdbc.query("SELECT id," + s.column + " FROM " + s.table + " WHERE " + s.column + " IS NOT NULL",
        (org.springframework.jdbc.core.RowCallbackHandler) row -> {
          try {
            JsonNode tree = JSON.readTree(row.getString(2));
            if (!(tree instanceof ObjectNode object)) throw new SQLException("失效快照结构异常：" + s.table);
            consumer.accept(row.getLong(1), object);
          } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new SQLException("无法读取失效快照", e);
          }
        });
  }

  private static boolean transform(ObjectNode root, Snapshot s, Identity ids) throws SQLException {
    String parent = s.type == 1 ? "finishedProductId" : "accessoryProductId";
    boolean changed = remap(root, s.store ? "productId" : "id", s.type, ids);
    for (var item : root.path("attributes")) changed |= remap(item, parent, s.type, ids);
    if (s.store) {
      for (var item : root.path("skus")) changed |= remap(item,"skuId",s.type + 3,ids);
    } else {
      for (var item : root.path("variants")) {
        changed |= remap(item, parent, s.type, ids);
        changed |= remap(item, "id", s.type + 3, ids);
      }
      for (String field : List.of("markupPrices","guidePrices")) {
        for (var item : root.path(field)) {
          changed |= remap(item, parent, s.type, ids);
          changed |= remap(item, "skuId", s.type + 3, ids);
        }
      }
    }
    return changed;
  }

  private static boolean remap(JsonNode object, String field, int type, Identity ids) throws SQLException {
    if (!object.hasNonNull(field)) return false;
    JsonNode value = object.get(field);
    long old;
    if (value.isIntegralNumber() && value.canConvertToLong()) {
      old = value.longValue();
    } else if (value.isTextual()) {
      try { old = Long.parseLong(value.textValue()); }
      catch (NumberFormatException e) { throw new SQLException("快照中的编号格式异常：" + field, e); }
    } else {
      throw new SQLException("快照中的编号格式异常：" + field);
    }
    long replacement = ids.map(type, old);
    if (replacement == old) return false;
    if (value.isTextual()) ((ObjectNode)object).put(field, Long.toString(replacement));
    else ((ObjectNode)object).put(field, replacement);
    return true;
  }
}

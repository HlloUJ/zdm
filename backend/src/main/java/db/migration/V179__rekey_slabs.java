package db.migration;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

public class V179__rekey_slabs extends BaseJavaMigration {
  private record Link(String table, String column, String scope) {}
  private static final List<Link> LINKS = List.of(
      new Link("slab_prices", "slab_id", "TRUE"),
      new Link("slab_off_shelf_records", "slab_id", "TRUE"),
      new Link("slab_operation_logs", "slab_id", "TRUE"),
      new Link("product_state_activity", "record_id", "t.kind='slab'"),
      new Link("media_references", "business_id", "t.business_domain IN ('SLAB','SLAB_OPERATIONS_INVALIDATION')"),
      new Link("slab_inventory", "id", "TRUE"));
  private static final String SNAPSHOT = "operations_invalidated_snapshot";

  @Override public boolean canExecuteInTransaction() { return false; }

  @Override public void migrate(Context context) throws SQLException {
    Connection connection = context.getConnection();
    boolean autoCommit = connection.getAutoCommit();
    int isolation = connection.getTransactionIsolation();
    JdbcTemplate db = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
    connection.setTransactionIsolation(Connection.TRANSACTION_SERIALIZABLE);
    connection.setAutoCommit(false);
    try {
      if (count(db, "SELECT COUNT(*) FROM slab_id_migration WHERE applied") > 0) {
        requireZero(db, "SELECT COUNT(*) FROM slab_id_migration WHERE NOT applied");
        return;
      }
      allocate(db);
      connection.commit();
      // A write in the gap between transactions must stop the cutover.
      requireZero(db, "SELECT COUNT(*) FROM slab_inventory t LEFT JOIN slab_id_migration m ON m.old_id=t.id WHERE m.old_id IS NULL");
      requireZero(db, "SELECT COUNT(*) FROM slab_id_migration m LEFT JOIN slab_inventory t ON t.id=m.old_id WHERE t.id IS NULL");
      if (count(db,"SELECT @@SESSION.foreign_key_checks") != 1) throw new SQLException("大板换号前外键检查必须开启");
      requireZero(db, "SELECT COUNT(*) FROM information_schema.key_column_usage WHERE referenced_table_schema=DATABASE()"
          + " AND referenced_table_name='slab_inventory' AND NOT (table_schema=DATABASE() AND table_name IN"
          + " ('slab_prices','slab_off_shelf_records') AND column_name='slab_id' AND referenced_column_name='id')");
      db.execute("SET SESSION foreign_key_checks=0");
      try {
        Set<String> stamped = new HashSet<>(db.queryForList("SELECT table_name FROM information_schema.columns"
            + " WHERE table_schema=DATABASE() AND column_name='updated_at'", String.class));
        for (String path : paths(db)) updateSnapshot(db, path);
        for (Link link : LINKS) {
          String joined = " FROM " + link.table + " t JOIN slab_id_migration m ON t." + link.column + "=m.";
          requireZero(db, "SELECT COUNT(*)" + joined + "new_id WHERE " + link.scope);
          long expected = count(db, "SELECT COUNT(*)" + joined + "old_id WHERE " + link.scope);
          int updated = db.update("UPDATE " + link.table + " t JOIN slab_id_migration m ON m.old_id=t." + link.column
              + " SET t." + link.column + "=m.new_id" + (stamped.contains(link.table) ? ",t.updated_at=t.updated_at" : "")
              + " WHERE " + link.scope);
          if (expected != updated) throw new SQLException("大板换号更新条数不一致：" + link.table);
        }
        for (String child : List.of("slab_prices", "slab_off_shelf_records"))
          requireZero(db, "SELECT COUNT(*) FROM " + child + " c LEFT JOIN slab_inventory s ON c.slab_id=s.id WHERE s.id IS NULL");
        db.update("UPDATE slab_id_migration SET applied=TRUE");
        connection.commit();
      } finally {
        connection.rollback();
        db.execute("SET SESSION foreign_key_checks=1");
      }
    } finally {
      connection.rollback();
      connection.setAutoCommit(autoCommit);
      connection.setTransactionIsolation(isolation);
    }
  }

  private static void allocate(JdbcTemplate db) throws SQLException {
    Set<Long> reserved = new HashSet<>();
    for (Link link : LINKS)
      reserved.addAll(db.queryForList("SELECT DISTINCT t." + link.column + " FROM " + link.table + " t WHERE " + link.scope, Long.class));
    for (String path : paths(db)) {
      String value = "JSON_UNQUOTE(JSON_EXTRACT(" + SNAPSHOT + ",?))";
      reserved.addAll(db.queryForList("SELECT DISTINCT CAST(" + value + " AS UNSIGNED) FROM slab_inventory WHERE "
          + value + " REGEXP '^[0-9]+$'", Long.class, path, path));
    }
    for (Long assigned : db.queryForList("SELECT new_id FROM slab_id_migration", Long.class))
      if (!reserved.add(assigned)) throw new SQLException("已登记的新大板 ID 被旧记录占用");
    record Source(long id, Long minute) {}
    var records = db.query("SELECT t.id,FLOOR(UNIX_TIMESTAMP(t.created_at)/60) FROM slab_inventory t"
        + " LEFT JOIN slab_id_migration m ON m.old_id=t.id WHERE m.old_id IS NULL ORDER BY t.id",
        (row, index) -> new Source(row.getLong(1), row.getObject(2, Long.class)));
    Set<Long> exhausted = new HashSet<>();
    for (Source row : records) {
      boolean original = row.minute != null && row.minute > 0;
      long minute = original ? row.minute : System.currentTimeMillis()/60000;
      while (true) {
        Long id = exhausted.contains(minute) ? null : pick(minute, reserved);
        if (id != null) {
          db.update("INSERT INTO slab_id_migration(old_id,new_id,minute_source) VALUES(?,?,?)",
              row.id, id, original ? "original" : "migration");
          break;
        }
        exhausted.add(minute);
        original = false;
        long now = System.currentTimeMillis();
        minute = now/60000;
        if (exhausted.contains(minute)) {
          try { Thread.sleep(60000-now%60000); }
          catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new SQLException("大板换号被中断", e); }
          minute = System.currentTimeMillis()/60000;
        }
      }
    }
  }

  private static Long pick(long minute, Set<Long> reserved) {
    int start = ThreadLocalRandom.current().nextInt(1000);
    for (int i=0; i<1000; i++) {
      long id = minute*10000 + 6000 + (start+i)%1000;
      if (reserved.add(id)) return id;
    }
    return null;
  }

  private static List<String> paths(JdbcTemplate db) {
    List<String> paths = new ArrayList<>(List.of("$.id"));
    for (String field : List.of("markupPrices","offShelfRecords","sourceOffShelfRecords")) {
      long size = count(db, "SELECT COALESCE(MAX(JSON_LENGTH(" + SNAPSHOT + ",'$." + field + "')),0) FROM slab_inventory");
      for (int i=0; i<size; i++) paths.add("$." + field + "[" + i + "].slabId");
    }
    return paths;
  }

  private static void updateSnapshot(JdbcTemplate db, String path) {
    String value = "JSON_EXTRACT(t." + SNAPSHOT + ",?)";
    String asId = "CASE WHEN JSON_UNQUOTE(" + value + ") REGEXP '^[0-9]+$'"
        + " THEN CAST(JSON_UNQUOTE(" + value + ") AS DECIMAL(20,0)) END";
    Long occupied = db.queryForObject("SELECT COUNT(*) FROM slab_inventory t JOIN slab_id_migration m ON "
        + asId + "=m.new_id", Long.class, path, path);
    if (occupied != 0) throw new IllegalStateException("大板失效快照已使用迁移目标 ID");
    for (String type : List.of("INTEGER", "STRING")) {
      String replacement = type.equals("INTEGER") ? "m.new_id" : "CAST(m.new_id AS CHAR)";
      db.update("UPDATE slab_inventory t JOIN slab_id_migration m ON " + asId + "=m.old_id"
          + " SET t." + SNAPSHOT + "=JSON_SET(t." + SNAPSHOT + ",?," + replacement + "),t.updated_at=t.updated_at"
          + " WHERE JSON_TYPE(" + value + ")=?", path, path, path, path, type);
    }
  }

  private static long count(JdbcTemplate db, String sql) { return db.queryForObject(sql, Long.class); }
  private static void requireZero(JdbcTemplate db, String sql) throws SQLException {
    if (count(db, sql) != 0) throw new SQLException("大板换号遇到不一致的编号、外键或历史关联");
  }
}

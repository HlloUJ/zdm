package db.migration;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.MissingNode;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;

/** Fill the additive group column using original SKU membership, leaving business rows and logs intact. */
public class V184__backfill_catalog_spec_groups extends BaseJavaMigration {
  private record Catalog(String kind) {
    String products() { return kind + "_products"; }
    String variants() { return kind + "_product_variants"; }
    String productKey() { return kind + "_product_id"; }
    String logs() { return kind + "_operation_logs"; }
  }
  private record Member(long sku, String dimension, String value) {}
  private record Sku(long id, boolean deleted, JsonNode snapshot, JsonNode groups, Map<String, Member> members) {}
  private record Product(long id, JsonNode dimensions) {}
  private record Evidence(JsonNode row, Map<Long, JsonNode> active, boolean savedDeleted) {}
  private record Totals(int filled, int unresolved) {}
  private static final ObjectMapper JSON = new ObjectMapper();
  private static final System.Logger LOG = System.getLogger(V184__backfill_catalog_spec_groups.class.getName());

  @Override public boolean canExecuteInTransaction() { return false; }

  @Override public void migrate(Context context) throws SQLException {
    Connection connection = context.getConnection();
    boolean autoCommit = connection.getAutoCommit();
    connection.setAutoCommit(false);
    try {
      backfill(new JdbcTemplate(new SingleConnectionDataSource(connection, true)));
      connection.commit();
    } catch (SQLException | RuntimeException error) {
      connection.rollback();
      throw error;
    } finally {
      connection.setAutoCommit(autoCommit);
    }
  }

  public static void backfill(JdbcTemplate db) {
    for (var catalog : List.of(new Catalog("finished"), new Catalog("accessory"))) {
      var products = db.query("SELECT DISTINCT p.id,p.spec_dimensions FROM " + catalog.products() + " p"
          + " JOIN " + catalog.variants() + " v ON v." + catalog.productKey() + "=p.id WHERE v.display_mode='layered'",
          (row, index) -> new Product(row.getLong(1), parse(row.getString(2))));
      int filled = 0;
      int unresolved = 0;
      for (var product : products) {
        var result = fillProduct(db, catalog, product);
        filled += result.filled();
        unresolved += result.unresolved();
      }
      LOG.log(System.Logger.Level.INFO, "{0}规格分组补录更新 {1} 条，缺少完整分组依据 {2} 条。",
          catalog.kind(), filled, unresolved);
    }
  }

  private static Totals fillProduct(JdbcTemplate db, Catalog catalog, Product product) {
    var skus = new LinkedHashMap<Long, Sku>();
    db.query("SELECT id,spec_deleted,sales_attributes,deleted_snapshot,spec_group_ids FROM " + catalog.variants()
        + " WHERE " + catalog.productKey() + "=? AND display_mode='layered' ORDER BY sku_order,id",
        row -> {
          long id = row.getLong("id");
          boolean deleted = row.getBoolean("spec_deleted");
          var snapshot = parse(row.getString("deleted_snapshot"));
          var dimensions = deleted ? snapshot.path("dimensions") : product.dimensions();
          var attributes = parse(row.getString("sales_attributes"));
          var members = new LinkedHashMap<String, Member>();
          for (var dimension : dimensions) {
            String key = dimension.path("key").asText();
            String value = deleted
                ? dimension.path("values").path(0).asText(attributes.path(key).asText("")).trim()
                : attributes.path(key).asText("").trim();
            if (!key.isEmpty() && !value.isEmpty()) members.put(key, new Member(id, key, value));
          }
          skus.put(id, new Sku(id, deleted, snapshot, parse(row.getString("spec_group_ids")), members));
        }, product.id());
    var groups = new Groups();
    var currentOptions = new LinkedHashMap<List<String>, List<Member>>();
    for (var sku : skus.values()) {
      for (var member : sku.members().values()) {
        String existing = sku.groups().path(member.dimension()).asText("");
        if (!existing.isEmpty()) groups.remember(member, existing);
        if (!sku.deleted()) {
          currentOptions.computeIfAbsent(List.of(member.dimension(), member.value()), key -> new ArrayList<>()).add(member);
        }
      }
    }
    for (var members : currentOptions.values()) {
      // Older product definitions have one active option per value. A later run must
      // never merge two already identified options just because their labels match.
      long identified = members.stream().map(groups.assigned::get).filter(java.util.Objects::nonNull).distinct().count();
      if (identified > 1) continue;
      groups.observed.addAll(members);
      for (var member : members) groups.link(members.getFirst(), member);
    }

    var events = deletionEvents(db, catalog, product.id(), skus);
    for (var sku : skus.values()) {
      if (!sku.deleted()) continue;
      var dimensions = sku.snapshot().path("dimensions");
      preservePeers(groups, skus, sku.members().get(dimensions.path(0).path("key").asText()), sku.snapshot().path("firstGroupSkuIds"));
      preservePeers(groups, skus, sku.members().get(dimensions.path(dimensions.size() - 1).path("key").asText()), sku.snapshot().path("peerSkuIds"));
      var event = events.get(sku.id());
      if (event == null) continue;
      for (var member : sku.members().values()) {
        if (!member.value().equals(value(event.row(), member.dimension()))) continue;
        if (!event.savedDeleted()) groups.observed.add(member);
        event.active().forEach((peerId, row) -> {
          var peerSku = skus.get(peerId);
          var peer = peerSku == null ? null : peerSku.members().get(member.dimension());
          if (peer != null && peer.sku() != member.sku() && member.value().equals(value(row, member.dimension()))) {
            groups.link(member, peer);
          }
        });
      }
    }

    int updates = 0;
    int unresolved = 0;
    for (var sku : skus.values()) {
      var result = sku.groups().isObject() ? (com.fasterxml.jackson.databind.node.ObjectNode) sku.groups().deepCopy()
          : JSON.createObjectNode();
      for (var member : sku.members().values()) {
        if (!result.hasNonNull(member.dimension()) && groups.observed.contains(member)) {
          result.put(member.dimension(), groups.id(catalog, product.id(), member));
        }
      }
      if (sku.members().isEmpty() || sku.members().keySet().stream().anyMatch(key -> !result.hasNonNull(key))) {
        unresolved++;
        LOG.log(System.Logger.Level.INFO, "规格分组补录缺少完整依据，类型 {0}，商品 {1}，规格 {2}。",
            catalog.kind(), Long.toString(product.id()), Long.toString(sku.id()));
      }
      if (!result.isEmpty() && !result.equals(sku.groups())) {
        updates += db.update("UPDATE " + catalog.variants() + " SET spec_group_ids=?,updated_at=updated_at"
            + " WHERE id=? AND " + catalog.productKey() + "=?", result.toString(), sku.id(), product.id());
      }
    }
    return new Totals(updates, unresolved);
  }

  private static Map<Long, Evidence> deletionEvents(JdbcTemplate db, Catalog catalog, long product, Map<Long, Sku> skus) {
    var events = new HashMap<Long, Evidence>();
    if (skus.values().stream().noneMatch(Sku::deleted)) return events;
    db.query("SELECT change_details FROM " + catalog.logs() + " WHERE product_id=? AND business_client_code='supply-chain'"
        + " AND JSON_VALID(change_details) ORDER BY id",
        row -> {
          var change = parse(row.getString(1)).path("销售规格");
          if (!change.path("before").isArray() || !change.path("after").isArray()) return;
          var before = rows(change.path("before"), true);
          var after = rows(change.path("after"), true);
          var archived = rows(change.path("after"), false);
          // Drafts born deleted have no active before-row. Use only peers proven to span the save.
          var carried = new HashMap<Long, JsonNode>();
          before.forEach((id, spec) -> {
            if (after.containsKey(id) && spec.path("salesAttributes").equals(after.get(id).path("salesAttributes"))) carried.put(id, spec);
          });
          for (var sku : skus.values()) {
            if (!sku.deleted() || after.containsKey(sku.id())) continue;
            if (before.containsKey(sku.id())) {
              events.put(sku.id(), new Evidence(before.get(sku.id()), before, false));
            } else if (!events.containsKey(sku.id()) && sku.snapshot().path("deletedDraft").asBoolean()
                && archived.containsKey(sku.id())) {
              events.put(sku.id(), new Evidence(archived.get(sku.id()), carried, true));
            }
          }
        }, product);
    return events;
  }

  private static Map<Long, JsonNode> rows(JsonNode source, boolean active) {
    var rows = new LinkedHashMap<Long, JsonNode>();
    for (var row : source) {
      long id = row.path("skuId").asLong(row.path("id").asLong());
      if (id > 0 && active == !row.hasNonNull("specRemoval")) rows.put(id, row);
    }
    return rows;
  }

  private static void preservePeers(Groups groups, Map<Long, Sku> skus, Member member, JsonNode peers) {
    if (member == null || !peers.isArray()) return;
    groups.observed.add(member);
    for (var id : peers) {
      var sku = skus.get(id.asLong());
      if (sku != null) groups.link(member, sku.members().get(member.dimension()));
    }
  }

  private static String value(JsonNode row, String dimension) {
    return row.path("salesAttributes").path(dimension).asText("").trim();
  }

  private static JsonNode parse(String text) {
    if (text == null) return MissingNode.getInstance();
    try {
      return JSON.readTree(text);
    } catch (JsonProcessingException error) {
      throw new IllegalStateException("无法解析规格分组补录数据", error);
    }
  }

  private static final class Groups {
    private final Map<Member, Member> parents = new HashMap<>();
    private final Map<Member, String> assigned = new HashMap<>();
    private final Set<Member> observed = new HashSet<>();

    void remember(Member member, String id) {
      String previous = assigned.putIfAbsent(root(member), id);
      if (previous != null && !previous.equals(id)) throw new IllegalStateException("分组补录发现冲突的已有编号");
      observed.add(member);
    }

    private Member root(Member member) {
      Member parent = parents.get(member);
      if (parent == null) return member;
      Member found = root(parent);
      parents.put(member, found);
      return found;
    }

    void link(Member left, Member right) {
      if (right == null || !left.dimension().equals(right.dimension()) || !left.value().equals(right.value())) return;
      Member a = root(left);
      Member b = root(right);
      if (a.equals(b)) return;
      String aId = assigned.get(a);
      String bId = assigned.get(b);
      if (aId != null && bId != null && !aId.equals(bId)) return;
      Member winner = a.sku() < b.sku() ? a : b;
      Member other = winner.equals(a) ? b : a;
      parents.put(other, winner);
      if (aId != null || bId != null) assigned.put(winner, aId == null ? bId : aId);
      observed.add(left);
      observed.add(right);
    }

    String id(Catalog catalog, long product, Member member) {
      return assigned.computeIfAbsent(root(member), base -> UUID.nameUUIDFromBytes(
          (catalog.kind() + "/" + product + "/" + base.dimension() + "/" + base.sku())
              .getBytes(StandardCharsets.UTF_8)).toString());
    }
  }
}

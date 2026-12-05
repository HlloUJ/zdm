package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.function.BiFunction;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class CatalogSpecChanges {
  enum Kind {
    FINISHED("finished"), ACCESSORY("accessory");
    final String key;
    Kind(String key) { this.key = key; }
    String products() { return key + "_products"; }
    String listings() { return "store_" + products(); }
    String productKey() { return key + "_product_id"; }
  }
  static final String STALE = "商品规格已变化，请刷新后重试";
  static final String LOCKED = "已上架规格不能修改，请删除原规格后新增";
  static final long OPERATIONS = 0;
  public record Task(long skuId, String state, JsonNode snapshot) {}
  record Owner(long product, long listing) {}
  interface Dimension {
    String key();
    String name();
    List<String> values();
  }
  interface StoreHistory {
    long id();
    JsonNode snapshot();
  }

  private final org.mybatis.spring.SqlSessionTemplate session;
  private final com.zdm.platform.storeexit.StoreExitTargetService storeTargets;
  private final JdbcTemplate jdbc;
  private final NamedParameterJdbcTemplate named;
  private final ObjectMapper json;
  CatalogSpecChanges(JdbcTemplate jdbc, ObjectMapper json, org.mybatis.spring.SqlSessionTemplate session,
      com.zdm.platform.storeexit.StoreExitTargetService storeTargets) {
    this.storeTargets = storeTargets;
    this.session = session;
    this.jdbc = jdbc;
    this.named = new NamedParameterJdbcTemplate(jdbc);
    this.json = json;
  }

  static void checkRevision(Long expected, long actual) {
    if ((expected == null ? 0L : expected.longValue()) != actual) throw new IllegalArgumentException(STALE);
  }

  static void validateIdentity(List<? extends CatalogSpecVariant> previous, List<? extends CatalogSpecVariant> submitted,
      List<? extends Dimension> before, List<? extends Dimension> after) {
    var existing = previous.stream().collect(Collectors.toMap(CatalogSpecVariant::getId, Function.identity()));
    for (var row : submitted) {
      if (row.getId() == null) continue;
      var old = existing.get(row.getId());
      if (old == null) throw new IllegalArgumentException(STALE);
      if (!Objects.equals(old.getVariantLabel(), row.getVariantLabel())
          || !Objects.equals(old.getDisplayMode(), row.getDisplayMode())
          || !attributes(old).equals(attributes(row))
          || !Objects.equals(old.getMaterial(), row.getMaterial()) || !Objects.equals(old.getColor(), row.getColor())
          || !Objects.equals(old.getLengthValue(), row.getLengthValue()) || !Objects.equals(old.getSizeValue(), row.getSizeValue())
          || ("layered".equals(row.getDisplayMode()) && !dimensionKeys(before).equals(dimensionKeys(after)))) {
        throw new IllegalArgumentException(LOCKED);
      }
    }
  }

  private static Map<String,String> attributes(CatalogSpecVariant row) {
    return row.getSalesAttributes() == null ? Map.of() : row.getSalesAttributes().entrySet().stream()
        .filter(e -> e.getValue() != null && !e.getValue().isEmpty())
        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
  }
  private static List<String> dimensionKeys(List<? extends Dimension> dims) {
    return dims == null ? List.of() : dims.stream().map(d -> d.key() + "/" + d.name()).toList();
  }

  static <T extends Dimension> List<T> visibleDimensions(List<T> dims,
      List<? extends CatalogSpecVariant> variants, BiFunction<T,List<String>,T> copy) {
    if (dims == null) return null;
    return dims.stream().map(d -> {
      var values = variants.stream().map(CatalogSpecChanges::attributes)
          .map(attrs -> attrs.get(d.key())).collect(Collectors.toSet());
      return copy.apply(d, d.values().stream().filter(values::contains).toList());
    }).filter(d -> !d.values().isEmpty()).toList();
  }

  Map<Owner,List<Task>> tasks(Kind kind, Collection<Long> products, Collection<Long> listings) {
    Map<Owner,List<Task>> result = new HashMap<>();
    if (products.isEmpty() || listings.isEmpty()) return result;
    named.query("SELECT product_id,listing_id,sku_id,task_state,snapshot FROM catalog_spec_tasks "
        + "WHERE product_kind=:kind AND product_id IN (:products) AND listing_id IN (:listings) ORDER BY sku_id",
        Map.of("kind",kind.key,"products",products,"listings",listings), row -> {
          String snapshot = row.getString("snapshot");
          JsonNode data = null;
          try { if (snapshot != null) data = json.readTree(snapshot); }
          catch (com.fasterxml.jackson.core.JsonProcessingException e) { throw new IllegalStateException("规格快照读取失败", e); }
          result.computeIfAbsent(new Owner(row.getLong("product_id"),row.getLong("listing_id")), key -> new ArrayList<>())
              .add(new Task(row.getLong("sku_id"),row.getString("task_state"),data));
        });
    return result;
  }

  List<Task> tasks(Kind kind, long product, long listing) {
    return tasks(kind,List.of(product),List.of(listing)).getOrDefault(new Owner(product,listing),List.of());
  }
  static Set<Long> pricing(List<Task> tasks) {
    return tasks.stream().filter(t -> t.state().equals("pricing")).map(Task::skuId).collect(Collectors.toSet());
  }

  void sourceSaved(Kind kind, long product, Set<Long> added, Set<Long> removed, boolean published,
      boolean held, JsonNode before, List<? extends StoreHistory> stores) {
    if (added.isEmpty() && removed.isEmpty()) return;
    jdbc.update("UPDATE " + kind.products() + " SET spec_revision=spec_revision+1 WHERE id=?",product);
    session.clearCache();
    if (!published) return;
    var hidden = pricing(tasks(kind,product,OPERATIONS));
    for (long sku : added) put(kind,product,OPERATIONS,sku,"pricing",null);
    for (long sku : removed) {
      if (hidden.contains(sku)) {
        clear(kind,product,OPERATIONS,sku,"pricing");
        continue;
      }
      if (held) put(kind,product,OPERATIONS,sku,"removed",snapshot(before,sku));
      for (var store : stores) {
        put(kind,product,store.id(),sku,"removed",snapshot(store.snapshot(),sku));
      }
    }
    if (removed.stream().anyMatch(sku -> !hidden.contains(sku))) {
      for (var store : stores) bumpListing(kind,product,store.id());
    }
    bumpOperations(kind,product);
  }

  private JsonNode snapshot(JsonNode source, long sku) {
    var result = json.createObjectNode();
    for (var variant : source.path("销售规格")) {
      if (variant.path("skuId").asLong() == sku) { result.set("variant",variant); break; }
    }
    var attributes = result.path("variant").path("salesAttributes");
    var names = result.putObject("attributeNames");
    attributes.fieldNames().forEachRemaining(key -> {
      if (source.path("销售属性名称").has(key)) names.set(key,source.path("销售属性名称").get(key));
    });
    var dimensions = result.putArray("dimensions");
    for (var dim : source.path("规格维度")) {
      String key = dim.path("key").asText();
      if (attributes.hasNonNull(key)) {
        var saved = dimensions.addObject();
        saved.put("key",key).set("name",dim.get("name"));
        saved.putArray("values").add(attributes.get(key).asText());
      }
    }
    for (var guide : source.path("指导价")) {
      if (guide.path("skuId").asLong() == sku) { result.set("guide",guide); break; }
    }
    var tiers = result.putArray("tiers");
    for (var tier : source.path("层级价格")) if (tier.path("skuId").asLong() == sku) tiers.add(tier);
    return result;
  }

  void finishOperations(Kind kind, long product, Collection<Long> priced, Collection<Long> removed) {
    boolean changed = acknowledgeRemovals(kind,product,OPERATIONS,removed);
    var opened = new HashSet<Long>();
    for (long sku : priced) {
      if (clear(kind,product,OPERATIONS,sku,"pricing")) opened.add(sku);
    }
    if (!opened.isEmpty()) {
      var writable = storeTargets.lockStores(jdbc.queryForList("SELECT DISTINCT store_id FROM " + kind.listings()
          + " WHERE " + kind.productKey() + "=? ORDER BY store_id",Long.class,product));
      var listings = writable.isEmpty() ? List.<Long>of() : named.queryForList("SELECT id FROM " + kind.listings()
          + " WHERE " + kind.productKey() + "=:product AND store_id IN (:stores) ORDER BY id FOR UPDATE",
          Map.of("product",product,"stores",writable),Long.class);
      for (long listing : listings) {
        for (long sku : opened) put(kind,product,listing,sku,"pricing",null);
        bumpListing(kind,product,listing);
      }
    }
    if (changed || !opened.isEmpty()) bumpOperations(kind,product);
    session.clearCache();
  }

  void finishStore(Kind kind, long product, long listing, Collection<Long> priced, Collection<Long> removed) {
    boolean changed = acknowledgeRemovals(kind,product,listing,removed);
    for (long sku : priced) changed |= clear(kind,product,listing,sku,"pricing");
    if (changed) bumpListing(kind,product,listing);
  }

  private boolean acknowledgeRemovals(Kind kind, long product, long listing, Collection<Long> removed) {
    for (long sku : removed) {
      if (!clear(kind,product,listing,sku,"removed")) throw new IllegalArgumentException(STALE);
    }
    return !removed.isEmpty();
  }
  private boolean clear(Kind kind, long product, long listing, long sku, String state) {
    return jdbc.update("DELETE FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND listing_id=? "
        + "AND sku_id=? AND task_state=?",kind.key,product,listing,sku,state) == 1;
  }
  private void put(Kind kind, long product, long listing, long sku, String state, JsonNode snapshot) {
    String columns = "INSERT INTO catalog_spec_tasks(product_kind,product_id,listing_id,sku_id,task_state,snapshot,tenant_id,store_id) ";
    String update = " ON DUPLICATE KEY UPDATE task_state=VALUES(task_state),snapshot=VALUES(snapshot)";
    String data = snapshot == null ? null : snapshot.toString();
    if (listing == OPERATIONS) {
      jdbc.update(columns + "VALUES(?,?,?,?,?,?,NULL,NULL)" + update,kind.key,product,listing,sku,state,data);
    } else {
      jdbc.update(columns + "SELECT ?,?,?,?,?,?,l.tenant_id,l.store_id FROM " + kind.listings()
          + " l WHERE l.id=? AND l." + kind.productKey() + "=?" + update,kind.key,product,listing,sku,state,data,listing,product);
    }
  }
  private void bumpOperations(Kind kind, long product) {
    jdbc.update("UPDATE " + kind.products() + " SET operations_spec_revision=operations_spec_revision+1 WHERE id=?",product);
  }
  private void bumpListing(Kind kind, long product, long listing) {
    jdbc.update("UPDATE " + kind.listings() + " SET spec_revision=spec_revision+1 WHERE id=? AND "
        + kind.productKey() + "=?",listing,product);
  }
}

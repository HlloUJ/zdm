package com.zdm.platform.inventory;

import com.zdm.platform.common.CatalogId;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Comparator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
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
    String variants() { return key + "_product_variants"; }
    String listings() { return "store_" + products(); }
    String productKey() { return key + "_product_id"; }
    CatalogId skuIds() { return this == FINISHED ? CatalogId.FINISHED_SKU : CatalogId.ACCESSORY_SKU; }
  }
  static final String STALE = "商品规格已变化，请刷新后重试";
  static final String LOCKED = "已上架规格的构建属性不能修改";
  static final long OPERATIONS = 0;
  public record Task(long skuId, String state, JsonNode snapshot, boolean handled,
      boolean supplierRemoved, boolean operationsRemoved) {}
  record OperationsSpec(long skuId, JsonNode snapshot) {}
  record SelectionSpec(long skuId, JsonNode variant, JsonNode archive, BigDecimal partnerPrice) {}
  private static final String RETAINED_OPERATIONS_ARCHIVE = """
      CASE WHEN t.task_state='removed' THEN t.snapshot
        ELSE JSON_EXTRACT(t.snapshot,'$.previousRemoval.archive') END
      """;
  private static final String PENDING_OPERATIONS_REMOVAL = """
      t.store_id=0 AND t.handled=FALSE
      AND (t.task_state='removed' OR (t.task_state='pricing'
        AND JSON_UNQUOTE(JSON_EXTRACT(t.snapshot,'$.previousRemoval.state'))='pending'))
      """;
  record Owner(long product, long storeId) {}
  static final Comparator<JsonNode> REMOVAL_ORDER = Comparator
      .comparingLong((JsonNode snapshot) -> snapshot.path("removalRevision").asLong()).reversed()
      .thenComparing(Comparator.comparingLong((JsonNode snapshot) -> snapshot.path("removedAt").asLong()).reversed())
      .thenComparingLong(snapshot -> snapshot.path("skuPosition").asLong(Long.MAX_VALUE));
  private record ListingCategory(long storeId, Long categoryId) {}
  interface Dimension {
    String key();
    String name();
    List<String> values();
    Boolean withImage();
  }

  // The upload option is independent of display order, pricing and product attributes.
  record DisplayDimension(String key, String name, List<String> values) {}

  static List<DisplayDimension> displayDimensions(List<? extends Dimension> dimensions) {
    return dimensions == null ? null : dimensions.stream()
        .map(d -> new DisplayDimension(d.key(), d.name(), d.values())).toList();
  }
  interface StoreHistory {
    long storeId();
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

  static void validateReactivationRequests(List<? extends CatalogSpecVariant> submitted, boolean editing) {
    if (submitted == null) return;
    var restored = new HashSet<Long>();
    var retained = submitted.stream().map(CatalogSpecVariant::getId).filter(Objects::nonNull).collect(Collectors.toSet());
    for (var row : submitted) {
      Long source = row.getReactivatedFromSkuId();
      if (source != null && (!editing || row.getId() != null || retained.contains(source) || !restored.add(source))) {
        throw new IllegalArgumentException(STALE);
      }
    }
  }

  static void validateSavedVariants(List<? extends CatalogSpecVariant> previous, List<? extends CatalogSpecVariant> submitted,
      List<? extends Dimension> before, List<? extends Dimension> after) {
    var existing = previous.stream().collect(Collectors.toMap(CatalogSpecVariant::getId, Function.identity()));
    for (var row : submitted) {
      if (row.getId() == null) continue;
      var old = existing.get(row.getId());
      if (old == null) throw new IllegalArgumentException(STALE);
      if (!Objects.equals(old.getVariantLabel(), row.getVariantLabel())
          || !Objects.equals(old.getDisplayMode(), row.getDisplayMode())
          || !sameDimensionValues(attributes(old), attributes(row), before)
          || !Objects.equals(old.getMaterial(), row.getMaterial()) || !Objects.equals(old.getColor(), row.getColor())
          || !Objects.equals(old.getLengthValue(), row.getLengthValue()) || !Objects.equals(old.getSizeValue(), row.getSizeValue())
          || ("layered".equals(row.getDisplayMode()) && !dimensionKeys(before).equals(dimensionKeys(after)))) {
        throw new IllegalArgumentException(LOCKED);
      }
      if (old.getCostPrice() != null && row.getCostPrice() == null) {
        throw new IllegalArgumentException("请完善每个规格的成本价");
      }
    }
  }

  private static boolean sameDimensionValues(Map<String,String> before, Map<String,String> after,
      List<? extends Dimension> dimensions) {
    return dimensions == null || dimensions.stream().allMatch(
        dimension -> Objects.equals(before.get(dimension.key()), after.get(dimension.key())));
  }

  static boolean updatedExistingSku(List<? extends CatalogSpecVariant> previous, List<? extends CatalogSpecVariant> submitted) {
    var old = previous.stream().collect(Collectors.toMap(CatalogSpecVariant::getId, Function.identity()));
    return submitted.stream().anyMatch(row -> {
      var before = old.get(row.getId());
      return before != null && (!Objects.equals(before.getStock(), row.getStock())
          || !Objects.equals(before.getAllowOversell(), row.getAllowOversell())
          || !Objects.equals(before.getVariantLabel(), row.getVariantLabel())
          || !attributes(before).equals(attributes(row))
          || !sameCost(before.getCostPrice(), row.getCostPrice()));
    });
  }

  private static boolean sameCost(BigDecimal before, BigDecimal after) {
    return before == null ? after == null : after != null && before.compareTo(after) == 0;
  }

  private static Map<String,String> attributes(CatalogSpecVariant row) {
    return row.getSalesAttributes() == null ? Map.of() : row.getSalesAttributes().entrySet().stream()
        .filter(e -> e.getValue() != null && !e.getValue().isEmpty())
        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
  }
  private static List<String> dimensionKeys(List<? extends Dimension> dims) {
    return dims == null ? List.of() : dims.stream().map(d -> d.key() + "/" + d.name()).sorted().toList();
  }

  static boolean changedDisplayOrder(List<? extends CatalogSpecVariant> previous, List<? extends CatalogSpecVariant> submitted,
      List<? extends Dimension> before, List<? extends Dimension> after) {
    if (!Objects.equals(displayDimensions(before == null ? List.of() : before),
        displayDimensions(after == null ? List.of() : after))) return true;
    if (submitted.stream().anyMatch(row -> "layered".equals(row.getDisplayMode()))) return false;
    var oldIds = previous.stream().map(CatalogSpecVariant::getId).toList();
    var oldIdSet = new HashSet<>(oldIds);
    var retainedIds = submitted.stream().map(CatalogSpecVariant::getId).filter(oldIdSet::contains).toList();
    var retainedIdSet = new HashSet<>(retainedIds);
    return !oldIds.stream().filter(retainedIdSet::contains).toList().equals(retainedIds);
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

  static <V extends CatalogSpecVariant> List<V> confirmedStoreVariants(List<V> variants, List<Task> tasks) {
    var pending = pricing(tasks.stream().filter(task -> !task.handled()).toList());
    return pending.isEmpty() ? variants : variants.stream().filter(variant -> !pending.contains(variant.getId())).toList();
  }

  static int stockOf(List<? extends CatalogSpecVariant> variants) {
    long total = variants.stream().map(CatalogSpecVariant::getStock).filter(Objects::nonNull)
        .mapToLong(Integer::longValue).sum();
    if (total > Integer.MAX_VALUE) throw new IllegalArgumentException("总库存超出允许范围");
    return (int) total;
  }

  Map<Owner,List<Task>> tasks(Kind kind, Collection<Long> products, Collection<Long> storeIds) {
    return tasks(kind, products, storeIds, false);
  }

  Map<Owner,List<Task>> tasks(Kind kind, Collection<Long> products, Collection<Long> storeIds, boolean includeHandled) {
    Map<Owner,List<Task>> result = new HashMap<>();
    if (products.isEmpty() || storeIds.isEmpty()) return result;
    named.query("""
        SELECT t.product_id,t.store_id,t.sku_id,t.task_state,
          CASE WHEN t.task_state='removed' THEN t.snapshot END AS snapshot,t.handled,v.spec_group_ids,
          v.sku_order,CAST(UNIX_TIMESTAMP(v.updated_at)*1000 AS UNSIGNED) AS sku_removed_at,
          t.task_state='removed' AND COALESCE(v.spec_deleted,TRUE) AS supplier_removed,
          t.task_state='removed' AND COALESCE(ops.task_state='removed' AND ops.handled,FALSE) AS operations_removed,
          CASE WHEN t.task_state='removed' AND t.handled=FALSE
            THEN IF(ops.task_state='removed',ops.snapshot,JSON_EXTRACT(ops.snapshot,'$.previousRemoval.archive'))
          END AS operations_prices,
          s.store_level_id,
          %s AS legacy_peer_ids
        FROM catalog_spec_tasks t
        LEFT JOIN %s v ON v.%s=t.product_id AND v.id=t.sku_id
        LEFT JOIN stores s ON s.id=t.store_id AND s.tenant_id=t.tenant_id
        LEFT JOIN catalog_spec_tasks ops ON t.store_id<>0 AND ops.product_kind=t.product_kind
          AND ops.product_id=t.product_id AND ops.store_id=0 AND ops.sku_id=t.sku_id
        WHERE t.product_kind=:kind AND t.product_id IN (:products) AND t.store_id IN (:storeIds)
        """.formatted(legacyPeers(kind, "t.snapshot"), kind.variants(), kind.productKey())
        + (includeHandled ? "" : " AND t.handled=FALSE") + " ORDER BY t.sku_id",
        Map.of("kind",kind.key,"products",products,"storeIds",storeIds), row -> {
          var owner = new Owner(row.getLong("product_id"), row.getLong("store_id"));
          var snapshot = archivedSnapshot(row.getString("snapshot"), row.getString("legacy_peer_ids"),
              row.getString("spec_group_ids"));
          includeLegacyOrder(snapshot, row);
          var operationsPrices = readSnapshot(row.getString("operations_prices"));
          if (snapshot instanceof ObjectNode archive && operationsPrices instanceof ObjectNode prices) {
            copyOperationsPrices(archive, prices, row.getObject("store_level_id", Long.class));
          }
          result.computeIfAbsent(owner, key -> new ArrayList<>()).add(new Task(row.getLong("sku_id"),
              row.getString("task_state"), snapshot, row.getBoolean("handled"),
              row.getBoolean("supplier_removed"), row.getBoolean("operations_removed")));
        });
    return result;
  }

  private void copyOperationsPrices(ObjectNode store, ObjectNode operations, Long level) {
    if (operations.path("guide").isObject()) {
      store.set("guide", storePriceFields(operations.get("guide"), List.of("skuId", "variantLabel", "price")));
    }
    if (operations.path("tiers").isArray()) {
      var tiers = store.putArray("tiers");
      for (var tier : operations.path("tiers")) {
        if (level != null && tier.path("storeLevelId").asLong() == level) {
          tiers.add(storePriceFields(tier, List.of("skuId", "variantLabel", "storeLevelId", "storeLevelName", "price")));
          break;
        }
      }
    }
  }

  private ObjectNode storePriceFields(JsonNode source, List<String> fields) {
    var price = json.createObjectNode();
    for (String field : fields) {
      if (source.has(field)) price.set(field, source.get(field));
    }
    return price;
  }

  static List<Task> pendingRemovals(List<Task> tasks) {
    return tasks.stream().filter(task -> "removed".equals(task.state()) && !task.handled()).toList();
  }

  static List<Task> followPendingStoreRemovalPrices(List<Task> tasks, BigDecimal coefficient) {
    if (coefficient == null) return tasks;
    return tasks.stream().map(task -> {
      if (task.handled() || !"removed".equals(task.state()) || !(task.snapshot() instanceof ObjectNode original)
          || !followsStorePricing(original)) return task;
      var snapshot = original.deepCopy();
      applyArchivedFollowPrice(snapshot, coefficient);
      return new Task(task.skuId(), task.state(), snapshot, false, task.supplierRemoved(), task.operationsRemoved());
    }).toList();
  }

  private static boolean followsStorePricing(ObjectNode snapshot) {
    return "auto".equals(snapshot.path("variant").path("priceMode").asText());
  }

  private static void applyArchivedFollowPrice(ObjectNode snapshot, BigDecimal coefficient) {
    if (!(snapshot.get("variant") instanceof ObjectNode variant) || !followsStorePricing(snapshot)) return;
    var amount = StoreFinishedSalePriceService.calculate(decimal(snapshot.path("tiers").path(0).path("price")), coefficient);
    if (amount != null) {
      variant.put("salePrice", amount);
      variant.put("saleCoefficient", coefficient);
    }
  }

  List<Task> tasks(Kind kind, long product, long storeId) {
    return tasks(kind, List.of(product), List.of(storeId)).getOrDefault(new Owner(product, storeId), List.of());
  }

  List<Task> editorTasks(Kind kind, long product, long storeId) {
    return editorTasks(kind, product, List.of(storeId)).getOrDefault(new Owner(product, storeId), List.of());
  }

  Map<Owner, List<Task>> editorTasks(Kind kind, long product, Collection<Long> storeIds) {
    return tasks(kind, List.of(product), storeIds, true);
  }

  Map<Long, List<OperationsSpec>> retainedOperationsSpecs(Kind kind, Collection<Long> products) {
    if (products.isEmpty()) return Map.of();
    Map<Long, List<OperationsSpec>> result = new HashMap<>();
    named.query("""
        SELECT t.product_id,t.sku_id,v.sku_order,
          CAST(UNIX_TIMESTAMP(v.updated_at)*1000 AS UNSIGNED) AS sku_removed_at,
          %s AS retained_snapshot
        FROM catalog_spec_tasks t
        LEFT JOIN %s v ON v.%s=t.product_id AND v.id=t.sku_id
        WHERE t.product_kind=:kind AND t.product_id IN (:products) AND %s
        ORDER BY t.product_id,t.sku_id
        """.formatted(RETAINED_OPERATIONS_ARCHIVE, kind.variants(), kind.productKey(), PENDING_OPERATIONS_REMOVAL),
        Map.of("kind", kind.key, "products", products), row -> {
      var archive = readSnapshot(row.getString("retained_snapshot"));
      if (archive != null && archive.path("variant").isObject()) {
        includeLegacyOrder(archive, row);
        result.computeIfAbsent(row.getLong("product_id"), ignored -> new ArrayList<>())
            .add(new OperationsSpec(row.getLong("sku_id"), archive));
      }
    });
    return result;
  }

  Map<Long, List<SelectionSpec>> selectionSpecs(Kind kind, Collection<Long> products, Long storeLevel) {
    if (products.isEmpty()) return Map.of();
    var parameters = new org.springframework.jdbc.core.namedparam.MapSqlParameterSource()
        .addValue("kind", kind.key).addValue("products", products).addValue("storeLevel", storeLevel);
    Map<Long, List<SelectionSpec>> result = new HashMap<>();
    // Only live, priced supply variants may enter a new selection.
    named.query("""
        SELECT v.%1$s AS product_id,v.id AS sku_id,v.sku_order,NULL AS sku_removed_at,
          JSON_OBJECT('variantLabel',v.variant_label,'stock',IF(v.inventory_opened,v.stock,0),'allowOversell',v.allow_oversell,'displayMode',v.display_mode,
            'salesAttributes',v.sales_attributes,'specGroupIds',v.spec_group_ids,'material',v.material,
            'lengthValue',v.length_value,'color',v.color,'sizeValue',v.size_value) AS variant,
          price.price AS partner_price,NULL AS archive,NULL AS spec_group_ids
        FROM %2$s v
        LEFT JOIN %3$s price ON price.%1$s=v.%1$s AND price.sku_id=v.id AND price.store_level_id=:storeLevel
        WHERE v.%1$s IN (:products) AND v.spec_deleted=FALSE AND NOT EXISTS (
          SELECT 1 FROM catalog_spec_tasks t
          WHERE t.product_kind=:kind AND t.product_id=v.%1$s AND t.store_id=0 AND t.sku_id=v.id
            AND (t.task_state='removed' OR t.handled=FALSE)
        )
        ORDER BY product_id,sku_order,sku_id
        """.formatted(kind.productKey(), kind.variants(), kind.key + "_product_prices"), parameters, row -> {
      var variant = readSnapshot(row.getString("variant"));
      if (variant == null || !variant.isObject()) return;
      result.computeIfAbsent(row.getLong("product_id"), ignored -> new ArrayList<>())
          .add(new SelectionSpec(row.getLong("sku_id"), variant, null, row.getBigDecimal("partner_price")));
    });
    return result;
  }

  private static BigDecimal archivedPartnerPrice(JsonNode archive, Long storeLevel) {
    if (storeLevel != null) {
      for (JsonNode tier : archive.path("tiers")) {
        if (tier.path("storeLevelId").asLong() == storeLevel) return decimal(tier.path("price"));
      }
    }
    return null;
  }

  private static void includeLegacyOrder(JsonNode snapshot, ResultSet row) throws SQLException {
    if (!(snapshot instanceof ObjectNode archive) || archive.hasNonNull("removalRevision")) return;
    Long order = row.getObject("sku_order", Long.class);
    if (!archive.hasNonNull("skuPosition") && order != null && order > 0) archive.put("skuPosition", order - 1);
    Long removedAt = row.getObject("sku_removed_at", Long.class);
    if (!archive.hasNonNull("removedAt") && removedAt != null) archive.put("removedAt", removedAt);
  }

  List<Task> sourceHistory(Kind kind, long product) {
    return sourceHistory(kind, List.of(product)).getOrDefault(product, List.of());
  }

  Map<Long,List<Task>> sourceHistory(Kind kind, Collection<Long> products) {
    Map<Long,List<Task>> result = new HashMap<>();
    if (products.isEmpty()) return result;
    named.query("SELECT v.id,v." + kind.productKey() + " AS product_id,v.deleted_snapshot,v.spec_group_ids,a.public_id AS image_public_id,"
        + legacyPeers(kind, "v.deleted_snapshot") + " AS legacy_peer_ids,"
        + legacyFirstGroupPeers(kind) + " AS legacy_first_group_ids FROM " + kind.variants() + " v"
        + " LEFT JOIN media_assets a ON a.id=CAST(JSON_UNQUOTE(JSON_EXTRACT(v.deleted_snapshot,"
        + "'$.variant.specImage.mediaId')) AS UNSIGNED) AND a.media_type='image' AND a.access_level='public'"
        + " AND a.status<>'deleted'"
        + " WHERE v." + kind.productKey() + " IN (:products) AND v.spec_deleted=TRUE"
        + " AND JSON_EXTRACT(v.deleted_snapshot,'$.reactivatedAsSkuId') IS NULL ORDER BY v.sku_order,v.id",
        Map.of("products", products), row -> {
          var snapshot = archivedSnapshot(row.getString("deleted_snapshot"), row.getString("legacy_peer_ids"),
              row.getString("spec_group_ids"));
          if (snapshot != null && snapshot.path("variant").path("specImage") instanceof ObjectNode image
              && row.getString("image_public_id") != null) {
            image.put("url", "/api/open/media/" + row.getString("image_public_id"));
          }
          var firstGroup = row.getString("legacy_first_group_ids");
          if (snapshot instanceof ObjectNode archive && firstGroup != null) {
            archive.set("firstGroupSkuIds", readSnapshot(firstGroup));
          }
          result.computeIfAbsent(row.getLong("product_id"), key -> new ArrayList<>())
              .add(new Task(row.getLong("id"), "removed", snapshot, true, true, false));
        });
    return result;
  }

  // A deleted SKU keeps its own immutable reference even when a live group replaces its image.
  void retainRemovedImages(Kind kind, long product, Map<String, Long> media,
      com.zdm.platform.media.MediaAssetService assets) {
    var validated = new HashSet<Long>();
    jdbc.query("SELECT id,JSON_UNQUOTE(JSON_EXTRACT(deleted_snapshot,'$.variant.specImage.mediaId')) AS media_id"
        + " FROM " + kind.variants() + " WHERE " + kind.productKey() + "=? AND spec_deleted=TRUE"
        + " AND JSON_EXTRACT(deleted_snapshot,'$.reactivatedAsSkuId') IS NULL",
        (org.springframework.jdbc.core.RowCallbackHandler) row -> {
          Long id = row.getObject("media_id") == null ? null : row.getLong("media_id");
          if (id == null) return;
          if (validated.add(id)) CatalogSpecImage.requireImage(assets, id);
          media.put("specSku:removed:" + row.getLong("id"), id);
        }, product);
  }

  // Old archives did not save their peers. Read the SKUs that could already have existed at deletion.
  private String legacyPeers(Kind kind, String archive) {
    return """
        CASE WHEN v.spec_deleted=TRUE AND JSON_EXTRACT(%s,'$.peerSkuIds') IS NULL THEN (
          SELECT COALESCE(JSON_ARRAYAGG(peer.id),JSON_ARRAY()) FROM %s peer
          WHERE peer.%s=v.%s AND peer.id<>v.id
            AND (peer.created_at<v.updated_at OR (peer.created_at=v.updated_at AND peer.sku_order<=v.sku_order))
        ) END
        """.formatted(archive, kind.variants(), kind.productKey(), kind.productKey()).strip();
  }

  private String legacyFirstGroupPeers(Kind kind) {
    return """
        CASE WHEN JSON_LENGTH(JSON_EXTRACT(v.deleted_snapshot,'$.dimensions'))>1
            AND JSON_EXTRACT(v.deleted_snapshot,'$.firstGroupSkuIds') IS NULL THEN (
          SELECT COALESCE(JSON_ARRAYAGG(peer.id),JSON_ARRAY()) FROM %s peer
          WHERE peer.%s=v.%s AND peer.id<>v.id
            AND (peer.created_at<v.updated_at OR (peer.created_at=v.updated_at AND peer.sku_order<=v.sku_order))
            AND (peer.spec_deleted=FALSE OR peer.updated_at>=v.updated_at)
            AND TRIM(JSON_UNQUOTE(JSON_EXTRACT(peer.sales_attributes, CONCAT('$.', JSON_QUOTE(
                JSON_UNQUOTE(JSON_EXTRACT(v.deleted_snapshot,'$.dimensions[0].key')))))))
              = TRIM(JSON_UNQUOTE(JSON_EXTRACT(v.deleted_snapshot,'$.dimensions[0].values[0]')))
        ) END
        """.formatted(kind.variants(), kind.productKey(), kind.productKey()).strip();
  }

  private JsonNode archivedSnapshot(String data, String legacyPeers, String groups) {
    JsonNode snapshot = readSnapshot(data);
    if (snapshot instanceof ObjectNode archived) {
      if (legacyPeers != null) archived.set("peerSkuIds", readSnapshot(legacyPeers));
      if (groups != null && archived.path("variant") instanceof ObjectNode variant && !variant.hasNonNull("specGroupIds")) {
        variant.set("specGroupIds", readSnapshot(groups));
      }
    }
    return snapshot;
  }

  private static List<Task> removedHistory(List<Task> tasks) {
    return tasks.stream().filter(task -> "removed".equals(task.state())).toList();
  }

  static Map<Long, Task> editableRemovals(List<Task> tasks, Collection<Long> staged) {
    return tasks.stream().filter(task -> "removed".equals(task.state()) && !task.handled()
        && task.snapshot() != null && task.snapshot().path("variant").isObject()
        && !staged.contains(task.skuId())).collect(Collectors.toMap(Task::skuId, Function.identity()));
  }

  static BigDecimal decimal(JsonNode value) {
    return value.isNumber() ? value.decimalValue() : null;
  }

  void includeHistoryInLog(Map<String, Object> snapshot, List<Task> tasks) {
    var removed = removedHistory(tasks);
    if (removed.isEmpty()) return;
    ObjectNode history = json.createObjectNode();
    for (String field : List.of("销售规格", "规格维度", "销售属性名称", "指导价", "层级价格")) {
      if (snapshot.containsKey(field)) history.set(field, json.valueToTree(snapshot.get(field)));
    }
    addLogHistory(history, removed);
    history.fields().forEachRemaining(field -> snapshot.put(field.getKey(), field.getValue()));
  }

  void includeHistoryInLog(ObjectNode snapshot, List<Task> tasks) {
    var removed = removedHistory(tasks);
    if (!removed.isEmpty()) addLogHistory(snapshot, removed);
  }

  private void addLogHistory(ObjectNode snapshot, List<Task> removed) {
    var specs = logArray(snapshot, "销售规格");
    var names = snapshot.path("销售属性名称") instanceof ObjectNode object ? object : snapshot.putObject("销售属性名称");
    var dimensions = logArray(snapshot, "规格维度");
    var viewDimensions = new java.util.LinkedHashMap<String, ObjectNode>();
    dimensions.forEach(dimension -> {
      if (dimension instanceof ObjectNode node) viewDimensions.put(node.path("key").asText(), node);
    });
    for (Task task : removed) {
      JsonNode archive = task.snapshot() == null ? json.createObjectNode() : task.snapshot();
      ObjectNode row = archive.path("variant") instanceof ObjectNode variant ? variant.deepCopy()
          : json.createObjectNode().put("variantLabel", Long.toString(task.skuId()));
      row.remove("specImage");
      row.put("skuId", task.skuId());
      if (!row.hasNonNull("displayMode")) {
        row.put("displayMode", archive.path("dimensions").isEmpty() ? "single" : "layered");
      }
      row.put("specRemoval", task.handled() ? "handled" : "pending");
      if (archive.has("peerSkuIds")) row.set("peerSkuIds", archive.get("peerSkuIds"));
      var archiveDimensions = archive.path("dimensions");
      if (archive.has("firstGroupSkuIds")) row.set("firstGroupSkuIds", archive.get("firstGroupSkuIds"));
      var removedRoot = archiveDimensions.path(0).path("key");
      if (removedRoot.isTextual()) row.put("removedFirstGroupKey", removedRoot.asText());
      var removedLeaf = archiveDimensions.path(archiveDimensions.size() - 1).path("key");
      if (removedLeaf.isTextual()) row.put("removedLeafKey", removedLeaf.asText());
      insertLogSku(specs, row, task.skuId());
      archive.path("attributeNames").fields().forEachRemaining(field -> {
        if (!names.has(field.getKey())) names.set(field.getKey(), field.getValue());
      });
      if (snapshot.has("指导价") && archive.path("guide").isObject()) logArray(snapshot, "指导价").add(archive.path("guide"));
      if (snapshot.has("层级价格")) archive.path("tiers").forEach(tier -> logArray(snapshot, "层级价格").add(tier));
    }
    if (viewDimensions.isEmpty()) {
      removed.stream().map(Task::snapshot).filter(Objects::nonNull).map(value -> value.path("dimensions"))
          .filter(values -> values.isArray() && !values.isEmpty()).findFirst().ifPresent(values ->
              values.forEach(value -> {
                if (value instanceof ObjectNode dimension) {
                  var copy = dimension.deepCopy();
                  viewDimensions.put(copy.path("key").asText(), copy);
                  dimensions.add(copy);
                }
              }));
    }
    viewDimensions.forEach((key, dimension) -> {
      var values = logArray(dimension, "values");
      var known = new HashSet<String>();
      values.forEach(value -> known.add(value.asText()));
      removed.stream().map(Task::snapshot).filter(Objects::nonNull)
          .map(value -> value.path("variant").path("salesAttributes").path(key).asText(""))
          .filter(value -> !value.isEmpty() && known.add(value)).forEach(values::add);
    });
  }

  private static void insertLogSku(ArrayNode specs, JsonNode row, long skuId) {
    int position = 0;
    while (position < specs.size() && specs.get(position).path("skuId").asLong() < skuId) position++;
    if (position < specs.size() && specs.get(position).path("skuId").asLong() == skuId) {
      specs.set(position, row);
    } else {
      specs.insert(position, row);
    }
  }

  void projectEditLog(Kind kind, long product, long storeId, Map<String, Object> snapshot, List<Task> tasks,
      boolean recordStock) {
    includeHistoryInLog(snapshot, tasks);
    Set<Long> pending = pricing(tasks);
    if (!pending.isEmpty()) excludePendingPricesFromLog(kind, product, storeId, snapshot, pending);
    if (recordStock) {
      long stock = 0;
      for (JsonNode row : json.valueToTree(snapshot.get("销售规格"))) {
        if (!"handled".equals(row.path("specRemoval").asText())) stock += row.path("stock").asLong();
      }
      snapshot.put("总库存", stock);
    }
  }

  private void excludePendingPricesFromLog(Kind kind, long product, long storeId, Map<String, Object> snapshot,
      Set<Long> skuIds) {
    for (String field : List.of("销售规格", "指导价", "层级价格")) {
      var visible = json.createArrayNode();
      for (JsonNode row : json.valueToTree(snapshot.get(field))) {
        if (!skuIds.contains(row.path("skuId").asLong())) visible.add(row);
      }
      snapshot.put(field, visible);
    }
    var previouslyRemoved = named.query("""
        SELECT sku_id, snapshot FROM catalog_spec_tasks
        WHERE product_kind=:kind AND product_id=:product AND store_id=:storeId
          AND task_state='pricing' AND sku_id IN (:skus)
          AND JSON_TYPE(JSON_EXTRACT(snapshot, '$.previousRemoval.archive.variant'))='OBJECT'
        ORDER BY sku_id
        """, Map.of("kind", kind.key, "product", product, "storeId", storeId, "skus", skuIds), (row, index) -> {
          var previous = readSnapshot(row.getString("snapshot")).path("previousRemoval");
          return new Task(row.getLong("sku_id"), "removed", previous.path("archive"),
              "handled".equals(previous.path("state").asText()), true, false);
        });
    includeHistoryInLog(snapshot, previouslyRemoved);
  }

  String withPreviousStoreRemovals(Kind kind, long id, String details) {
    if (!(readSnapshot(details) instanceof ObjectNode changes)) return details;
    try {
      return completePreviouslyRemovedLog(jdbc, json, kind, true, id, changes) ? changes.toString() : details;
    } catch (com.fasterxml.jackson.core.JsonProcessingException error) {
      throw new IllegalStateException("操作日志读取失败", error);
    }
  }

  // Older confirmations omitted the prior row. Use the preceding saved sales snapshot in the same log scope.
  static boolean completePreviouslyRemovedLog(JdbcTemplate jdbc, ObjectMapper json, Kind kind, boolean storeLog,
      long id, ObjectNode changes) throws com.fasterxml.jackson.core.JsonProcessingException {
    var specs = changes.path("销售规格");
    if (!changes.has("总库存") || !(specs.path("before") instanceof ArrayNode before)
        || !(specs.path("after") instanceof ArrayNode after)) return false;
    var present = new HashSet<Long>();
    before.forEach(row -> present.add(row.path("skuId").asLong()));
    var missing = new HashSet<Long>();
    for (JsonNode row : after) {
      long sku = row.path("skuId").asLong();
      if (sku > 0 && !row.hasNonNull("specRemoval") && !row.path("specPricingPending").asBoolean()
          && !present.contains(sku)) missing.add(sku);
    }
    if (missing.isEmpty()) return false;

    String table = (storeLog ? "store_" : "") + kind.key + "_operation_logs";
    String scope = storeLog
        ? "prior.tenant_id=entry.tenant_id AND prior.store_id=entry.store_id"
            + " AND prior." + kind.productKey()  + "=entry." + kind.productKey()
            + " AND NOT EXISTS (SELECT 1 FROM " + table + " boundary WHERE boundary.store_id=entry.store_id"
            + " AND boundary.tenant_id=entry.tenant_id AND boundary." + kind.productKey() + "=entry." + kind.productKey()
            + " AND boundary.operation_type IN ('SELECT','PURGE') AND boundary.id>prior.id AND boundary.id<=entry.id)"
        : "prior.product_id=entry.product_id AND prior.business_client_code=entry.business_client_code"
            + " AND prior.product_created_by_account_id <=> entry.product_created_by_account_id";
    var records = jdbc.queryForList("""
        SELECT prior.change_details FROM %s entry
        JOIN %s prior ON prior.id<entry.id AND %s
        WHERE entry.id=? AND JSON_TYPE(JSON_EXTRACT(prior.change_details, '$."销售规格".after'))='ARRAY'
        ORDER BY prior.id DESC LIMIT 1
        """.formatted(table, table, scope), String.class, id);
    if (records.isEmpty()) return false;
    var previous = json.readTree(records.getFirst());
    var restored = new HashSet<Long>();
    for (JsonNode row : previous.path("销售规格").path("after")) {
      long sku = row.path("skuId").asLong();
      String state = row.path("specRemoval").asText();
      if (missing.contains(sku) && ("handled".equals(state) || "pending".equals(state))) {
        insertLogSku(before, row, sku);
        restored.add(sku);
      }
    }
    if (restored.isEmpty()) return false;
    for (String field : List.of("指导价", "层级价格")) {
      if (changes.path(field).path("before") instanceof ArrayNode prices) {
        for (JsonNode price : previous.path(field).path("after")) {
          if (restored.contains(price.path("skuId").asLong())) prices.add(price);
        }
      }
    }
    return true;
  }

  static void retainChangedVariants(ObjectMapper json, Map<String, Object> before, Map<String, Object> after,
      Map<String, Object> changes, boolean includeSpecContext) {
    List<String> fields = List.of("销售规格", "指导价", "层级价格");
    if (fields.stream().noneMatch(changes::containsKey) && !changes.containsKey("规格维度")) { return; }
    Map<String, Map<String, JsonNode>> oldRows = variantBundles(json, before, fields);
    Map<String, Map<String, JsonNode>> newRows = variantBundles(json, after, fields);
    java.util.Set<String> changed = new java.util.LinkedHashSet<>(oldRows.keySet());
    changed.addAll(newRows.keySet());
    boolean hasRemovalContext = hasSpecLogHistory(json.valueToTree(before.get("销售规格")))
        || hasSpecLogHistory(json.valueToTree(after.get("销售规格")));
    if (!includeSpecContext && !hasRemovalContext && !changes.containsKey("规格维度")) {
      changed.removeIf(key -> Objects.equals(oldRows.get(key), newRows.get(key)));
    }
    for (String field : fields) {
      Map<String, Object> sides = new LinkedHashMap<>();
      for (String side : List.of("before", "after")) {
        Map<String, Object> snapshot = side.equals("before") ? before : after;
        var selected = json.createArrayNode();
        JsonNode rows = json.valueToTree(snapshot.get(field));
        if (rows != null && rows.isArray()) {
          rows.forEach(row -> {
            if (changed.contains(row.path("skuId").asText())) { selected.add(row); }
          });
        }
        sides.put(side, selected);
      }
      changes.put(field, sides);
    }
    for (String field : List.of("规格维度", "销售属性名称")) {
      Map<String, Object> sides = new LinkedHashMap<>();
      sides.put("before", before.get(field));
      sides.put("after", after.get(field));
      changes.put(field, sides);
    }
  }

  private static Map<String, Map<String, JsonNode>> variantBundles(ObjectMapper json, Map<String, Object> snapshot, List<String> fields) {
    Map<String, Map<String, JsonNode>> bundles = new LinkedHashMap<>();
    for (String field : fields) {
      JsonNode rows = json.valueToTree(snapshot.get(field));
      if (rows == null || !rows.isArray()) { continue; }
      rows.forEach(row -> {
        String key = row.path("skuId").asText();
        String entry = field.equals("层级价格") ? field + ":" + row.path("storeLevelId").asText() : field;
        bundles.computeIfAbsent(key, ignored -> new LinkedHashMap<>()).put(entry, row);
      });
    }
    return bundles;
  }

  private static ArrayNode logArray(ObjectNode object, String field) {
    return object.path(field) instanceof ArrayNode array ? array : object.putArray(field);
  }

  private static boolean hasSpecLogHistory(JsonNode rows) {
    for (JsonNode row : rows) {
      if (row.has("specRemoval")) return true;
    }
    return false;
  }

  long lastSkuOrder(Kind kind, long product) {
    return jdbc.queryForObject("SELECT COALESCE(MAX(sku_order),0) FROM " + kind.variants()
        + " WHERE " + kind.productKey() + "=?", Long.class, product);
  }

  private JsonNode readSnapshot(String snapshot) {
    if (snapshot == null) return null;
    try {
      return json.readTree(snapshot);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException("规格快照读取失败", e);
    }
  }

  static Set<Long> pricing(List<Task> tasks) {
    return tasks.stream().filter(t -> t.state().equals("pricing")).map(Task::skuId).collect(Collectors.toSet());
  }

  Map<Long, ObjectNode> archiveDrafts(Kind kind, long product, List<DeletedSpecDraft> drafts,
      List<? extends CatalogSpecVariant> variants, JsonNode template, CatalogSpecGroups.Write groups) {
    if (drafts.isEmpty()) return Map.of();
    var archived = new java.util.LinkedHashMap<Long, ObjectNode>();
    var names = ProductAttributeVersionService.names(template);
    long lastOrder = lastSkuOrder(kind, product);
    for (DeletedSpecDraft draft : drafts) {
      if (draft == null) throw new IllegalArgumentException("删除规格草稿不能为空");
      var archive = json.createObjectNode().put("deletedDraft", true);
      ObjectNode variant = json.valueToTree(draft);
      variant.remove(List.of("dimensionKeys", "peerVariantIndexes", "firstGroupVariantIndexes", "specGroupIds"));
      String mode = "layered".equals(draft.displayMode()) ? "layered" : "single";
      variant.put("displayMode", mode);
      variant.put("variantLabel", Objects.toString(draft.variantLabel(), ""));
      variant.put("stock", draft.stock());
      variant.putNull("costPrice");
      var attributes = draft.salesAttributes() == null ? Map.<String,String>of() : draft.salesAttributes();
      var attributeNames = archive.putObject("attributeNames");
      attributes.keySet().forEach(key -> {
        if (names.containsKey(key)) attributeNames.put(key, names.get(key));
      });
      var dimensions = archive.putArray("dimensions");
      var keys = "layered".equals(mode) && draft.dimensionKeys() != null ? draft.dimensionKeys() : List.<String>of();
      for (String key : keys) {
        if (key == null || key.isBlank()) throw new IllegalArgumentException(STALE);
        var dimension = dimensions.addObject().put("key", key).put("name", names.getOrDefault(key, key));
        String value = attributes.get(key);
        var values = dimension.putArray("values");
        if (value != null && !value.isBlank()) values.add(value);
      }
      String leaf = keys.isEmpty() ? null : keys.getLast();
      addDraftPeers(archive.putArray("peerSkuIds"), draft.peerVariantIndexes(), variants, attributes, leaf);
      if (keys.size() > 1 && draft.firstGroupVariantIndexes() != null) {
        addDraftPeers(archive.putArray("firstGroupSkuIds"), draft.firstGroupVariantIndexes(), variants, attributes, keys.getFirst());
      }
      variant.remove("specImage");
      var image = draft.specImage();
      if (image != null && (image.mediaId() == null || image.field() == null
          || !(keys.isEmpty() ? "specText".equals(image.field()) : keys.contains(image.field())))) {
        throw new IllegalArgumentException("规格图片必须对应当前销售规格");
      }
      var groupIds = groups.archivedDraft(draft, keys);
      if (!groupIds.isEmpty()) variant.set("specGroupIds", json.valueToTree(groupIds));
      archive.set("variant", variant);
      long order = ++lastOrder;
      long skuId = kind.skuIds().insert(id -> {
        variant.put("skuId", id);
        if (image != null) variant.putObject("specImage").put("field", image.field()).put("mediaId", image.mediaId());
        jdbc.update("INSERT INTO " + kind.variants() + " (id," + kind.productKey()
            + ",variant_label,display_mode,material,length_value,color,size_value,sales_attributes,spec_group_ids,cost_price,"
            + "sku_order,spec_deleted,deleted_snapshot) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,TRUE,?)",
            id, product, Objects.toString(draft.variantLabel(), ""), mode, draft.material(), draft.lengthValue(),
            draft.color(), draft.sizeValue(), json.valueToTree(attributes).toString(),
            groupIds.isEmpty() ? null : json.valueToTree(groupIds).toString(), null, order,
            archive.toString());
      });
      variant.remove("specImage");
      archived.put(skuId, archive);
    }
    session.clearCache();
    return archived;
  }

  private void addDraftPeers(ArrayNode peers, List<Integer> indexes, List<? extends CatalogSpecVariant> variants,
      Map<String, String> attributes, String key) {
    if (indexes == null) return;
    String value = key == null ? "" : Objects.toString(attributes.get(key), "").trim();
    for (Integer index : new java.util.LinkedHashSet<>(indexes)) {
      if (index == null || index < 0 || index >= variants.size()) throw new IllegalArgumentException(STALE);
      var peer = variants.get(index);
      if (!value.isEmpty() && value.equals(Objects.toString(attributes(peer).get(key), "").trim())) {
        peers.add(peer.getId());
      }
    }
  }

  void sourceSaved(Kind kind, long product, Set<Long> added, Set<Long> removed, boolean published,
      boolean held, boolean updated, JsonNode before, List<? extends StoreHistory> stores) {
    sourceSaved(kind, product, added, removed, published, held, updated, before, stores, List.of(), Map.of(), Map.of());
  }

  void sourceSaved(Kind kind, long product, Set<Long> added, Set<Long> removed, boolean published,
      boolean held, boolean updated, JsonNode before, List<? extends StoreHistory> stores,
      List<? extends CatalogSpecVariant> newVariants, Map<Long, ObjectNode> deletedDrafts) {
    sourceSaved(kind, product, added, removed, published, held, updated, before, stores, newVariants, deletedDrafts, Map.of());
  }

  void sourceSaved(Kind kind, long product, Set<Long> added, Set<Long> removed, boolean published,
      boolean held, boolean updated, JsonNode before, List<? extends StoreHistory> stores,
      List<? extends CatalogSpecVariant> newVariants, Map<Long, ObjectNode> deletedDrafts,
      Map<Long, CatalogSpecImageLog.Image> previousImages) {
    if (added.isEmpty() && removed.isEmpty() && deletedDrafts.isEmpty() && !updated) return;
    var removedSnapshots = new HashMap<Long, ObjectNode>();
    for (long sku : removed) {
      var previous = snapshot(before, sku, newVariants);
      removedSnapshots.put(sku, previous);
      archiveSourceSku(kind, product, sku, previous, before.path("销售规格"), newVariants, previousImages.get(sku));
    }
    jdbc.update("UPDATE " + kind.products() + " SET spec_revision=spec_revision+1 WHERE id=?", product);
    session.clearCache();
    if (!published) return;
    var hidden = pricing(tasks(kind, product, OPERATIONS));
    Map<Long, JsonNode> stillRetained = held && removed.stream().anyMatch(hidden::contains)
        ? retainedOperationsSpecs(kind, List.of(product)).getOrDefault(product, List.of()).stream()
            .collect(Collectors.toMap(OperationsSpec::skuId, OperationsSpec::snapshot))
        : Map.of();
    long removalRevision = removed.isEmpty() ? 0
        : jdbc.queryForObject("SELECT spec_revision FROM " + kind.products() + " WHERE id=?", Long.class, product);
    for (long sku : added) put(kind, product, OPERATIONS, sku, "pricing", null, false);
    for (long sku : removed) {
      boolean awaitingOperationsPrice = hidden.contains(sku);
      if (held) {
        var retained = stillRetained.get(sku);
        var removedSnapshot = removedSnapshots.get(sku).put("removalRevision", removalRevision);
        put(kind, product, OPERATIONS, sku, "removed", retained == null ? removedSnapshot : retained,
            awaitingOperationsPrice && retained == null);
      } else if (awaitingOperationsPrice) clear(kind, product, OPERATIONS, sku, "pricing");
      if (awaitingOperationsPrice) continue;
      for (var store : stores) {
        var archive = snapshot(store.snapshot(), sku, newVariants).put("removalRevision", removalRevision);
        put(kind, product, store.storeId(), sku, "removed", archive, false);
      }
    }
    deletedDrafts.forEach((sku, snapshot) -> {
      if (held) put(kind, product, OPERATIONS, sku, "removed", snapshot, true);
      var storeSnapshot = snapshot.deepCopy();
      ((ObjectNode) storeSnapshot.get("variant")).remove("costPrice");
      for (var store : stores) put(kind, product, store.storeId(), sku, "removed", storeSnapshot, true);
    });
    if (updated || !deletedDrafts.isEmpty() || removed.stream().anyMatch(sku -> !hidden.contains(sku))) {
      for (var store : stores) bumpListing(kind, product, store.storeId());
    }
    bumpOperations(kind, product);
  }

  void restoreReferencedSkus(Kind kind, long product, List<? extends CatalogSpecVariant> previous,
      List<? extends CatalogSpecVariant> submitted, List<? extends Dimension> dimensions) {
    var active = previous.stream().collect(Collectors.toMap(CatalogSpecVariant::getId, Function.identity()));
    for (var row : submitted) {
      Long source = row.getReactivatedFromSkuId();
      if (source == null) continue;
      var existing = active.get(source);
      if (existing != null) {
        requireRestoredStructure(row, existing.getDisplayMode(), attributes(existing), dimensions);
        if (existing.getCostPrice() != null && row.getCostPrice() == null) {
          throw new IllegalArgumentException("请完善每个规格的成本价");
        }
      } else {
        restoreArchivedSku(kind, product, source, row, dimensions);
      }
      row.setId(source);
      // Reactivating an archived identity restores only its physical book balance.
      row.setStock(jdbc.queryForObject("""
          SELECT COALESCE(SUM(quantity),0) FROM supply_inventory_balances
          WHERE product_kind=? AND sku_id=?
          """, Integer.class, kind.key, source));
    }
  }

  private void restoreArchivedSku(Kind kind, long product, long sku, CatalogSpecVariant row,
      List<? extends Dimension> dimensions) {
    String archived = " WHERE " + kind.productKey() + "=? AND id=? AND spec_deleted=TRUE"
        + " AND JSON_EXTRACT(deleted_snapshot,'$.reactivatedAsSkuId') IS NULL";
    var original = jdbc.query("SELECT display_mode,sales_attributes FROM " + kind.variants() + archived,
        (record, index) -> {
          Map<String,String> values = new HashMap<>();
          JsonNode sales = readSnapshot(record.getString("sales_attributes"));
          if (sales != null) sales.fields().forEachRemaining(field -> values.put(field.getKey(), field.getValue().asText()));
          requireRestoredStructure(row, record.getString("display_mode"), values, dimensions);
          return record.getString("display_mode");
        }, product, sku);
    if (original.size() != 1) throw new IllegalArgumentException(STALE);
    int updated = jdbc.update("UPDATE " + kind.variants() + " SET spec_deleted=FALSE, deleted_snapshot=NULL" + archived,
        product, sku);
    if (updated != 1) throw new IllegalArgumentException(STALE);
    session.clearCache();
  }

  private static void requireRestoredStructure(CatalogSpecVariant row, String displayMode, Map<String,String> before,
      List<? extends Dimension> dimensions) {
    if (!Objects.equals(displayMode, row.getDisplayMode())
        || ("layered".equals(displayMode) && !sameDimensionValues(before, attributes(row), dimensions))) {
      throw new IllegalArgumentException(LOCKED);
    }
  }

  private void archiveSourceSku(Kind kind, long product, long sku, ObjectNode before, JsonNode variantsBefore,
      List<? extends CatalogSpecVariant> submitted, CatalogSpecImageLog.Image image) {
    var supplierSnapshot = before.deepCopy();
    if (image != null && supplierSnapshot.path("variant") instanceof ObjectNode variant) {
      variant.putObject("specImage").put("field", image.field()).put("mediaId", image.mediaId());
    }
    supplierSnapshot.remove(List.of("guide", "tiers"));
    var dimensions = supplierSnapshot.path("dimensions");
    if (dimensions.size() > 1) {
      String key = dimensions.path(0).path("key").asText();
      String value = dimensions.path(0).path("values").path(0).asText("").trim();
      var firstGroup = supplierSnapshot.putArray("firstGroupSkuIds");
      var ids = new LinkedHashSet<Long>();
      for (var variant : variantsBefore) {
        long id = variant.path("skuId").asLong();
        if (id > 0 && id != sku && !variant.hasNonNull("specRemoval") && !value.isEmpty()
            && value.equals(variant.path("salesAttributes").path(key).asText("").trim())) {
          ids.add(id);
        }
      }
      // Match new children linked by the editor while the original group was still active.
      submitted.stream().filter(variant ->
          (variant.getRemovalPeerSkuIds().contains(sku) || variant.getReactivatedFromSkuId() != null)
              && !value.isEmpty() && value.equals(Objects.toString(attributes(variant).get(key), "").trim()))
          .forEach(variant -> ids.add(variant.getId()));
      ids.forEach(firstGroup::add);
    }
    int updated = jdbc.update("UPDATE " + kind.variants() + " SET spec_deleted=TRUE, deleted_snapshot=?"
        + " WHERE " + kind.productKey() + "=? AND id=? AND spec_deleted=FALSE", supplierSnapshot.toString(), product, sku);
    if (updated != 1) throw new IllegalArgumentException(STALE);
    // Clear the live price projections. Each client's historical prices were captured before this update.
    jdbc.update("DELETE FROM " + kind.key + "_product_guide_prices WHERE " + kind.productKey() + "=? AND sku_id=?", product, sku);
    jdbc.update("DELETE FROM " + kind.key + "_product_prices WHERE " + kind.productKey() + "=? AND sku_id=?", product, sku);
    jdbc.update("DELETE FROM store_" + kind.key + "_sale_prices WHERE sku_id=?", sku);
  }

  private ObjectNode snapshot(JsonNode source, long sku, List<? extends CatalogSpecVariant> newVariants) {
    var result = json.createObjectNode();
    int skuPosition = 0;
    for (var variant : source.path("销售规格")) {
      if (variant.path("skuId").asLong() == sku) {
        result.set("variant", variant);
        result.put("skuPosition", skuPosition);
        break;
      }
      skuPosition++;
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
        String value = attributes.get(key).asText();
        saved.putArray("values").add(value);
        int valuePosition = 0;
        for (var entry : dim.path("values")) {
          if (value.equals(entry.asText())) {
            saved.put("valuePosition", valuePosition);
            break;
          }
          valuePosition++;
        }
      }
    }
    var peers = result.putArray("peerSkuIds");
    String leaf = dimensions.path(dimensions.size() - 1).path("key").asText();
    String value = attributes.path(leaf).asText("").trim();
    if (!leaf.isEmpty() && !value.isEmpty()) {
      for (var variant : source.path("销售规格")) {
        long id = variant.path("skuId").asLong();
        if (id > 0 && id != sku && value.equals(variant.path("salesAttributes").path(leaf).asText("").trim())) {
          peers.add(id);
        }
      }
      newVariants.stream().filter(variant -> variant.getRemovalPeerSkuIds().contains(sku)
          && value.equals(Objects.toString(attributes(variant).get(leaf), "").trim()))
          .forEach(variant -> peers.add(variant.getId()));
    }
    for (var guide : source.path("指导价")) {
      if (guide.path("skuId").asLong() == sku) { result.set("guide",guide); break; }
    }
    var tiers = result.putArray("tiers");
    for (var tier : source.path("层级价格")) if (tier.path("skuId").asLong() == sku) tiers.add(tier);
    return result;
  }

  ObjectNode operationsPriceSnapshot(Kind kind, Task task, Object guide, List<?> tiers) {
    ObjectNode archive = task.snapshot().deepCopy();
    archive.set("guide", archivedPrice(kind, task, guide));
    var tierRows = archive.putArray("tiers");
    tiers.forEach(price -> tierRows.add(archivedPrice(kind, task, price)));
    return archive;
  }

  private ObjectNode archivedPrice(Kind kind, Task task, Object price) {
    ObjectNode row = json.valueToTree(price);
    row.remove(List.of("id", kind.key + "ProductId", "createdAt", "updatedAt"));
    row.set("variantLabel", task.snapshot().path("variant").get("variantLabel"));
    return row;
  }

  // store_id=0 retains the original SKU readiness marker. No operations approval is required.
  void releasePriced(Kind kind, Collection<Long> products) {
    var ids = products == null ? jdbc.queryForList("""
        SELECT DISTINCT t.product_id FROM catalog_spec_tasks t
        JOIN %s p ON p.id=t.product_id AND p.source_status<>'purged'
        WHERE t.product_kind=? AND t.store_id=0 AND t.task_state='pricing' AND t.handled=FALSE
        ORDER BY t.product_id
        """.formatted(kind.products()), Long.class, kind.key) : products;
    var available = CatalogPricing.progress(jdbc, kind.key, ids);
    for (long id : ids) {
      var current = available.get(id);
      if (current != null && !current.priced().isEmpty()) finishOperations(kind, id, current.priced(), List.of());
    }
  }

  void finishOperations(Kind kind, long product, Collection<Long> priced, Collection<Long> removed) {
    finishOperations(kind, product, priced, removed, Map.of());
  }

  void finishOperations(Kind kind, long product, Collection<Long> priced, Collection<Long> removed,
      Map<Long, ObjectNode> editedArchives) {
    boolean changed = saveRemovalEdits(kind, product, OPERATIONS, editedArchives);
    changed |= acknowledgeRemovals(kind,product,OPERATIONS,removed);
    var opened = new HashSet<>(priced);
    if (!opened.isEmpty()) opened.retainAll(pricing(tasks(kind, product, OPERATIONS)));
    if (!opened.isEmpty() || !editedArchives.isEmpty()) {
      var writable = storeTargets.lockStores(jdbc.queryForList("SELECT DISTINCT store_id FROM " + kind.listings()
          + " WHERE " + kind.productKey() + "=? ORDER BY store_id",Long.class,product));
      var listings = writable.isEmpty() ? List.<ListingCategory>of() : named.query(
          "SELECT store_id,store_category_id FROM " + kind.listings()
          + " WHERE " + kind.productKey() + "=:product AND store_id IN (:stores) ORDER BY store_id FOR UPDATE",
          Map.of("product",product,"stores",writable), (row, index) -> new ListingCategory(
              row.getLong("store_id"), row.getObject("store_category_id", Long.class)));
      var pendingByStore = tasks(kind, List.of(product), listings.stream().map(ListingCategory::storeId).toList());
      for (var listingCategory : listings) {
        long storeId = listingCategory.storeId();
        var snapshots = new LinkedHashMap<Long, ObjectNode>();
        for (var task : pendingByStore.getOrDefault(new Owner(product, storeId), List.of())) {
          if ("removed".equals(task.state()) && (editedArchives.containsKey(task.skuId()) || opened.contains(task.skuId()))
              && task.snapshot() instanceof ObjectNode archive) snapshots.put(task.skuId(), archive);
        }
        if (listingCategory.categoryId() != null && snapshots.values().stream().anyMatch(CatalogSpecChanges::followsStorePricing)) {
          var coefficient = StoreSalePriceCategories.coefficient(jdbc, listingCategory.storeId(), kind.key, listingCategory.categoryId());
          snapshots.values().forEach(archive -> applyArchivedFollowPrice(archive, coefficient));
        }
        boolean storeChanged = saveRemovalEdits(kind, product, storeId, snapshots);
        for (long sku : opened) put(kind, product, storeId, sku, "pricing", null, false);
        if (storeChanged || !opened.isEmpty()) bumpListing(kind,product,storeId);
      }
    }
    for (long sku : opened) clear(kind, product, OPERATIONS, sku, "pricing");
    if (changed || !opened.isEmpty()) bumpOperations(kind,product);
    session.clearCache();
  }

  void finishStore(Kind kind, long product, long storeId, Collection<Long> priced, Collection<Long> removed,
      Map<Long, ObjectNode> editedArchives) {
    boolean changed = saveRemovalEdits(kind, product, storeId, editedArchives);
    changed |= acknowledgeRemovals(kind,product,storeId,removed);
    for (long sku : priced) changed |= clear(kind,product,storeId,sku,"pricing");
    if (changed) bumpListing(kind,product,storeId);
  }

  private boolean saveRemovalEdits(Kind kind, long product, long storeId, Map<Long, ObjectNode> editedArchives) {
    editedArchives.forEach((sku, archive) -> {
      int count = jdbc.update("UPDATE catalog_spec_tasks SET snapshot=? WHERE product_kind=? AND product_id=? "
          + "AND store_id=? AND sku_id=? AND task_state='removed' AND handled=FALSE",
          archive.toString(), kind.key, product, storeId, sku);
      if (count != 1) throw new IllegalArgumentException(STALE);
    });
    return !editedArchives.isEmpty();
  }

  private boolean acknowledgeRemovals(Kind kind, long product, long storeId, Collection<Long> removed) {
    for (long sku : removed) {
      int updated = jdbc.update("UPDATE catalog_spec_tasks SET handled=TRUE WHERE product_kind=? AND product_id=? "
          + "AND store_id=? AND sku_id=? AND task_state='removed' AND handled=FALSE", kind.key, product, storeId, sku);
      if (updated != 1) throw new IllegalArgumentException(STALE);
    }
    return !removed.isEmpty();
  }
  private boolean clear(Kind kind, long product, long storeId, long sku, String state) {
    return jdbc.update("DELETE FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND store_id=? "
        + "AND sku_id=? AND task_state=?",kind.key,product,storeId,sku,state) == 1;
  }
  private void put(Kind kind, long product, long storeId, long sku, String state, JsonNode snapshot, boolean handled) {
    String columns = "INSERT INTO catalog_spec_tasks(product_kind,product_id,store_id,sku_id,task_state,snapshot,handled,tenant_id) ";
    String update = " " + """
        ON DUPLICATE KEY UPDATE
          snapshot=CASE
            WHEN VALUES(task_state)='pricing' AND task_state='removed' AND snapshot IS NOT NULL
              THEN JSON_OBJECT('previousRemoval', JSON_OBJECT('state', IF(handled, 'handled', 'pending'), 'archive', snapshot))
            WHEN VALUES(task_state)='pricing' AND task_state='pricing' THEN snapshot
            ELSE VALUES(snapshot)
          END,
          task_state=VALUES(task_state),handled=VALUES(handled)
        """;
    String data = snapshot == null ? null : snapshot.toString();
    if (storeId == OPERATIONS) {
      jdbc.update(columns + "VALUES(?,?,?,?,?,?,?,NULL)" + update, kind.key, product, storeId, sku, state, data, handled);
    } else {
      jdbc.update(columns + "SELECT ?,?,?,?,?,?,?,l.tenant_id FROM " + kind.listings()
          + " l WHERE l.store_id=? AND l." + kind.productKey() + "=?" + update,
          kind.key, product, storeId, sku, state, data, handled, storeId, product);
    }
  }
  private void bumpOperations(Kind kind, long product) {
    jdbc.update("UPDATE " + kind.products() + " SET operations_spec_revision=operations_spec_revision+1 WHERE id=?",product);
  }
  private void bumpListing(Kind kind, long product, long storeId) {
    jdbc.update("UPDATE " + kind.listings() + " SET spec_revision=spec_revision+1 WHERE store_id=? AND "
        + kind.productKey() + "=?",storeId,product);
  }
}

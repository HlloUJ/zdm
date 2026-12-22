package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.media.MediaHistoryService;
import com.zdm.platform.security.CurrentIdentityProvider;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Records supplier edits and synchronizes existing store prices. */
@Service
public class AccessorySupplyEditAuditService {
  private static final Set<String> SALES = Set.of("销售规格", "规格维度", "销售属性名称", "指导价", "层级价格", "总库存");
  private static final Set<String> SYSTEM = Set.of("状态", "下架原因", "详细说明", "下架时间", "创建人", "创建时间", "商品ID", "发布类型");
  @org.springframework.beans.factory.annotation.Autowired
  private AccessoryStateActivityService stateActivities;
  @org.springframework.beans.factory.annotation.Autowired
  private CatalogSpecChanges specChanges;
  @org.springframework.beans.factory.annotation.Autowired
  private com.zdm.platform.storeexit.StoreExitTargetService exitTargets;
  private final JdbcTemplate jdbc;
  private final ObjectMapper json;
  private final CurrentIdentityProvider identities;
  private final MediaHistoryService history;
  private final StoreAccessorySalePriceService salePrices;

  public AccessorySupplyEditAuditService(JdbcTemplate jdbc, ObjectMapper json, CurrentIdentityProvider identities, MediaHistoryService history, StoreAccessorySalePriceService salePrices) {
    this.jdbc = jdbc; this.json = json; this.identities = identities; this.history = history; this.salePrices = salePrices;
  }

  record StoreSnapshot(long storeId, JsonNode snapshot) implements CatalogSpecChanges.StoreHistory {}
  record EditContext(JsonNode before, String sourceStatus, List<StoreSnapshot> stores,
      List<CatalogSpecChanges.Task> sourceHistory, Map<Long, CatalogSpecImageLog.Image> images) {}

  EditContext prepare(AccessoryProduct product, Map<String, Object> before) {
    JsonNode snapshot = json.valueToTree(before);
    var writableStores = exitTargets.lockStores(jdbc.queryForList("SELECT DISTINCT store_id FROM store_accessory_products WHERE accessory_product_id=? ORDER BY store_id", Long.class, product.getId()));
    writableStores.forEach(salePrices::lockCategories);
    String storeIds = writableStores.isEmpty() ? "NULL" : writableStores.stream().map(String::valueOf).collect(java.util.stream.Collectors.joining(","));
    var stores = jdbc.query("""
        SELECT listing.store_id,listing.store_category_id,store.store_level_id
        FROM store_accessory_products listing JOIN stores store ON store.id=listing.store_id
        JOIN accessory_products product ON product.id=listing.accessory_product_id
        WHERE listing.accessory_product_id=?
          AND listing.store_id IN (%s)
        ORDER BY listing.store_id FOR UPDATE
        """.replace("%s", storeIds), (row, index) -> new StoreSnapshot(row.getLong("store_id"),
            storeSnapshot(snapshot, product.getId(), row.getLong("store_id"), row.getObject("store_category_id", Long.class), row.getObject("store_level_id", Long.class))), product.getId());
    return new EditContext(snapshot, product.getSourceStatus(), stores,
        specChanges.sourceHistory(CatalogSpecChanges.Kind.ACCESSORY, product.getId()), CatalogSpecImageLog.capture(product.getVariants()));
  }

  void record(AccessoryProduct product, EditContext context, Map<String, Object> afterMap) {
    record(product, context, afterMap, true);
  }

  void record(AccessoryProduct product, EditContext context, Map<String, Object> afterMap, boolean logSourceEdit) {
    JsonNode after = json.valueToTree(afterMap);
    Set<String> changed = new LinkedHashSet<>();
    after.fieldNames().forEachRemaining(key -> {
      if (!SYSTEM.contains(key) && !Objects.equals(context.before().get(key), after.get(key))) { changed.add(key); }
    });
    // Presentation order belongs to its corresponding product/sales attributes.
    changed.remove("字段顺序");
    if (!Objects.equals(context.before().path("字段顺序").path("sales"), after.path("字段顺序").path("sales"))) { changed.add("销售属性名称"); }
    if (!Objects.equals(context.before().path("字段顺序").path("product"), after.path("字段顺序").path("product"))) { changed.add("商品属性"); }
    var sourceHistory = logSourceEdit
        ? specChanges.sourceHistory(CatalogSpecChanges.Kind.ACCESSORY, product.getId())
        : List.<CatalogSpecChanges.Task>of();
    if (logSourceEdit && !context.sourceHistory().equals(sourceHistory)) changed.add("销售规格");
    boolean salesAffectingPrices = changed.stream().anyMatch(SALES::contains);
    var images = CatalogSpecImageLog.capture(product.getVariants());
    boolean imageChange = logSourceEdit && !context.images().equals(images);
    if (imageChange) {
      changed.add("销售规格");
      if (CatalogSpecImageLog.productMedia(context.before()).equals(CatalogSpecImageLog.productMedia(after))) {
        changed.remove("媒体");
      }
    }
    boolean statusChanged = !Objects.equals(context.sourceStatus(), product.getSourceStatus());
    if (changed.isEmpty() && !statusChanged) { return; }
    boolean sales = salesAffectingPrices || imageChange;
    boolean info = changed.stream().anyMatch(key -> !SALES.contains(key));
    String subject = info && sales ? "商品信息及销售规格" : sales ? "商品销售规格" : "商品信息";
    String event = UUID.randomUUID().toString();
    // Read the UTC timestamp independently of JVM and database session zones.
    LocalDateTime time = Objects.requireNonNull(jdbc.queryForObject("SELECT UTC_TIMESTAMP",
        (row, index) -> row.getObject(1, LocalDateTime.class)), "Database UTC timestamp is required");
    var actor = identities.require();
    ObjectNode sourceBefore = (ObjectNode) context.before().deepCopy();
    ObjectNode sourceAfter = (ObjectNode) after.deepCopy();
    sourceBefore.put("状态", context.sourceStatus()); sourceAfter.put("状态", product.getSourceStatus());
    sourceBefore.remove(List.of("指导价", "层级价格")); sourceAfter.remove(List.of("指导价", "层级价格"));
    if (logSourceEdit) {
      if (sales) {
        specChanges.includeHistoryInLog(sourceBefore, context.sourceHistory());
        specChanges.includeHistoryInLog(sourceAfter, sourceHistory);
        CatalogSpecImageLog.include(sourceBefore, context.images(), context.sourceHistory());
        CatalogSpecImageLog.include(sourceAfter, images, sourceHistory);
      }
      writeProductLog(product, "supply-chain", "UPDATE", changed.isEmpty() ? "编辑商品" : "该" + subject + "已被修改", sourceBefore, sourceAfter, changed, sales, event, time);
    }
    if (!salesAffectingPrices) { return; }
    for (StoreSnapshot store : context.stores()) {
      if (!exitTargets.lockStore(store.storeId())) { continue; }
      Long level = jdbc.queryForObject("SELECT store_level_id FROM stores WHERE id=?", Long.class, store.storeId());
      if (StoreSalePriceBasis.from(store.snapshot(), level).equals(StoreSalePriceBasis.from(after, level))) { continue; }
      salePrices.synchronizeSupplyEdit(store.storeId(), product.getId(), store.snapshot(), after, actor.accountId());
    }
  }

  private JsonNode storeSnapshot(JsonNode source, long productId, long storeId, Long categoryId, Long level) {
    ObjectNode result = (ObjectNode) source.deepCopy();
    result.remove(List.of("供应商", "状态", "下架原因", "详细说明", "下架时间"));
    var tiers = json.createArrayNode();
    source.path("层级价格").forEach(price -> {
      if (level != null && price.path("storeLevelId").asLong() == level) {
        ObjectNode safe = json.createObjectNode();
        for (String field : List.of("skuId", "variantLabel", "storeLevelId", "storeLevelName", "price")) { safe.set(field, price.path(field)); }
        tiers.add(safe);
      }
    });
    result.set("层级价格", tiers);
    var guides = json.createArrayNode();
    source.path("指导价").forEach(price -> {
      ObjectNode safe = json.createObjectNode();
      for (String field : List.of("skuId", "variantLabel", "price")) { safe.set(field, price.path(field)); }
      guides.add(safe);
    });
    result.set("指导价", guides);
    var pricing = salePrices.context(storeId, List.of(productId));
    source.path("销售规格").forEach(value -> {
      ObjectNode sku = (ObjectNode) value;
      // Work only on the deep copy; no supplier costs survive in store history.
      ObjectNode safe = null;
      for (JsonNode copy : result.path("销售规格")) {
        if (Objects.equals(copy.get("skuId"), sku.get("skuId"))) { safe = (ObjectNode) copy; break; }
      }
      if (safe == null) { return; }
      safe.remove(List.of("costPrice", "costPriceCoefficient"));
      ObjectNode row = safe;
      JsonNode tier = null;
      for (JsonNode price : tiers) { if (price.path("skuId").asLong() == sku.path("skuId").asLong()) { tier = price; break; } }
      java.math.BigDecimal base = tier != null && tier.path("price").isNumber() ? tier.path("price").decimalValue() : null;
      var effective = pricing.effective(productId, sku.path("skuId").asLong(), categoryId, base);
      row.set("salePrice", json.valueToTree(effective.amount()));
      row.set("saleCoefficient", json.valueToTree(effective.coefficient()));
      row.put("priceMode", effective.mode());
    });
    return result;
  }

  private ObjectNode changes(JsonNode before, JsonNode after, Set<String> changed, boolean sales, String event) {
    ObjectNode result = json.createObjectNode();
    Set<String> fields = new LinkedHashSet<>(changed);
    fields.removeAll(SYSTEM);
    if (sales) { fields.addAll(List.of("销售规格", "规格维度", "销售属性名称", "指导价", "层级价格")); }
    if (fields.contains("宝贝详情")) { fields.add("媒体"); }
    if (sales || fields.contains("商品属性")) { fields.add("字段顺序"); }
    for (String field : fields) {
      if (!before.has(field) && !after.has(field)) { continue; }
      ObjectNode value = result.putObject(field);
      value.set("before", before.path(field)); value.set("after", after.path(field));
      value.put("eventId", event);
      if ("商品分类".equals(field)) { value.put("pathRecorded", true); }
      if ("销售规格".equals(field)) { value.put("supplyEdit", true); }
    }
    return result;
  }

  private void writeProductLog(AccessoryProduct product, String client, String type, String summary,
      JsonNode before, JsonNode after, Set<String> changed, boolean sales, String event, LocalDateTime time) {
    var actor = identities.require();
    ObjectNode details = changes(before,after,changed,sales,event);
    if ("supply-chain".equals(client) && !Objects.equals(before.get("状态"), after.get("状态"))) {
      ObjectNode status = details.putObject("状态");
      status.set("before", before.path("状态")); status.set("after", after.path("状态")); status.put("eventId", event);
    }
    jdbc.update("""
        INSERT INTO accessory_operation_logs(product_id,product_name,merchant_code,publisher_type,product_created_by_account_id,
          business_client_code,operator_client_code,operator_identity_id,operation_type,operation_summary,
          before_status,after_status,change_details,operation_source,operator_name,operator_account_id,operated_at,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'MANUAL',?,?,?,?)
        """, product.getId(),product.getName(),product.getSku(),product.getPublisherType(),product.getCreatedByAccountId(),
        client,actor.clientCode(),actor.identityId(),type,summary,before.path("状态").asText(),after.path("状态").asText(),
        details.toString(),actor.displayName(),actor.accountId(),time,time);
    stateActivities.record("accessory",client,product.getId(),before.path("状态").asText(),after.path("状态").asText(),actor.accountId(),actor.clientCode(),type,null,null);
    Long id = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    retain("ACCESSORY_PRODUCT_LOG", id, before, after);
  }

  private void retain(String domain, Long id, JsonNode before, JsonNode after) {
    Map<String,Long> refs = new LinkedHashMap<>();
    for (String side : List.of("before", "after")) { (side.equals("before") ? before : after).path("媒体").forEach(media -> refs.put(side+":"+media.path("field").asText(),media.path("mediaId").asLong())); }
    history.retain(domain,id,refs);
  }
}

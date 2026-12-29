package com.zdm.platform.inventory;

import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Store-owned selection and prices over the shared accessory-product catalog and stock. */
@Service
public class StoreAccessoryProductService {
  public record SkuPrice(Long skuId, String label, Integer stock, BigDecimal costPrice,
      BigDecimal guidePrice, BigDecimal salePrice, String priceMode, BigDecimal saleCoefficient,
      String displayMode, Map<String, String> salesAttributes, String material,
      String lengthValue, String color, String sizeValue,
      @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
      Map<String, String> specGroupIds,
      @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
      CatalogSpecImage specImage, boolean allowOversell) {
    boolean priced() { return costPrice != null && guidePrice != null && salePrice != null; }
    public boolean available() { return (allowOversell || stock != null && stock > 0) && priced(); }
    public SkuPrice {
      specGroupIds = specGroupIds == null ? null : Map.copyOf(specGroupIds);
      salesAttributes = salesAttributes == null ? null
          : Collections.unmodifiableMap(new LinkedHashMap<>(salesAttributes));
    }
  }
  public record ProductView(Long productId, String editVersion, String name, String merchantCode,
      String status, String effectiveStatus, boolean sourceUnavailable, String sourceMessage,
      Integer totalStock, String imageUrl, List<String> imageUrls, String videoUrl,
      String detail, Long categoryId, String categoryName, Map<String, List<String>> attributeDisplayOrder,
      List<AccessoryProductAttributeEntry> attributes, List<AccessorySpecDimension> specDimensions,
      List<SkuPrice> skus, String createdByName, LocalDateTime createdAt, Map<String, String> attributeNames,
      String storeLevelName, Long storeCategoryId, String storeCategoryName, BigDecimal categoryCoefficient, String stateOperatorName, @com.fasterxml.jackson.annotation.JsonFormat(pattern = "yyyy-MM-dd'T'HH:mm:ss.SSSSSS'Z'") LocalDateTime stateOperatedAt, String warehouseEntryType, String warehouseEntryReason, String warehouseEntryDetail, List<ProductUpstreamState> upstreamStates,
      long specRevision, List<CatalogSpecChanges.Task> specChanges, boolean returnedToWarehouse) {
    public ProductView {
      specChanges = List.copyOf(specChanges);
      upstreamStates = upstreamStates == null ? List.of() : List.copyOf(upstreamStates);
      attributeDisplayOrder = attributeDisplayOrder == null ? null : Map.copyOf(attributeDisplayOrder.entrySet().stream()
          .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, entry -> List.copyOf(entry.getValue()))));
      imageUrls = List.copyOf(imageUrls);
      attributes = List.copyOf(attributes);
      specDimensions = specDimensions == null ? null : List.copyOf(specDimensions);
      skus = List.copyOf(skus);
      attributeNames = Map.copyOf(attributeNames);
    }

    @com.fasterxml.jackson.annotation.JsonProperty("localStatus")
    public String localStatus() { return status; }
    public List<String> imageUrls() { return List.copyOf(imageUrls); }
    public List<AccessoryProductAttributeEntry> attributes() { return List.copyOf(attributes); }
    public List<AccessorySpecDimension> specDimensions() {
      return specDimensions == null ? null : List.copyOf(specDimensions);
    }
    public List<SkuPrice> skus() { return List.copyOf(skus); }
    public Map<String, String> attributeNames() { return Map.copyOf(attributeNames); }
    public Map<String, List<String>> attributeDisplayOrder() { return attributeDisplayOrder == null ? null : Map.copyOf(attributeDisplayOrder); }
  }
  public record PoolProduct(Long id, String name, String merchantCode, Integer totalStock,
      String imageUrl, Long categoryId, BigDecimal guidePriceMin,
      BigDecimal guidePriceMax, BigDecimal partnerPriceMin, BigDecimal partnerPriceMax,
      String storeLevelName) {}
  public record PoolSku(Long skuId, String label, Integer stock, BigDecimal guidePrice,
      BigDecimal partnerPrice, String displayMode, Map<String, String> salesAttributes,
      String material, String lengthValue, String color, String sizeValue,
      @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
      Map<String, String> specGroupIds) {
    public PoolSku(Long skuId, String label, Integer stock, BigDecimal guidePrice,
        BigDecimal partnerPrice, String displayMode, Map<String, String> salesAttributes,
        String material, String lengthValue, String color, String sizeValue) {
      this(skuId, label, stock, guidePrice, partnerPrice, displayMode, salesAttributes,
          material, lengthValue, color, sizeValue, null);
    }
    public PoolSku {
      specGroupIds = specGroupIds == null ? null : Map.copyOf(specGroupIds);
      salesAttributes = salesAttributes == null ? null
          : Collections.unmodifiableMap(new LinkedHashMap<>(salesAttributes));
    }
  }
  public record PoolDetail(Long id, String name, String merchantCode, Integer totalStock,
      String imageUrl, List<String> imageUrls, String videoUrl, String detail,
      String categoryName, Map<String, List<String>> attributeDisplayOrder, List<AccessoryProductAttributeEntry> attributes,
      List<AccessorySpecDimension> specDimensions, List<PoolSku> skus, Map<String, String> attributeNames,
      String storeLevelName) {
    public PoolDetail {
      attributeDisplayOrder = attributeDisplayOrder == null ? null : Map.copyOf(attributeDisplayOrder.entrySet().stream()
          .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, entry -> List.copyOf(entry.getValue()))));
      imageUrls = List.copyOf(imageUrls);
      attributes = List.copyOf(attributes);
      specDimensions = List.copyOf(specDimensions);
      skus = List.copyOf(skus);
      attributeNames = Map.copyOf(attributeNames);
    }
    public Map<String, List<String>> attributeDisplayOrder() { return attributeDisplayOrder == null ? null : Map.copyOf(attributeDisplayOrder); }
  }
  public record LogEntry(Long id, Long productId, String productName,
      String operationType, String operationSummary, String beforeStatus, String afterStatus,
      String changeDetails, String operatorName, LocalDateTime operatedAt) {}
  public record LogPage(List<LogEntry> records, long total, int page, int pageSize) {
    public LogPage {
      records = List.copyOf(records);
    }
  }
  public record SalePriceInput(Long skuId, BigDecimal salePrice, String priceMode, BigDecimal saleCoefficient,
      boolean preservePricing) {
    public SalePriceInput(Long skuId, BigDecimal salePrice, String priceMode, BigDecimal saleCoefficient) {
      this(skuId, salePrice, priceMode, saleCoefficient, false);
    }
  }

  @org.springframework.beans.factory.annotation.Autowired
  private AccessoryStateActivityService stateActivities;
  @org.springframework.beans.factory.annotation.Autowired
  private CatalogSpecChanges specChanges;
  @org.springframework.beans.factory.annotation.Autowired
  private com.zdm.platform.media.MediaHistoryService mediaHistory;
  private static final CatalogSpecChanges.Kind SPEC_KIND = CatalogSpecChanges.Kind.ACCESSORY;
  private final JdbcTemplate jdbc;
  private final CityPartnerStoreScope scopes;
  private final AccessoryProductService products;
  private final AccessoryProductMapper productMapper;
  private final ObjectMapper json;
  private final StoreAccessoryLogReader logReader;
  private final StoreAccessorySelectionSnapshot selectionSnapshots;
  private final StoreAccessorySalePriceService salePrices;
  private final AccessoryOperationLogService operationLogs;

  public StoreAccessoryProductService(JdbcTemplate jdbc, CityPartnerStoreScope scopes,
      AccessoryProductService products, AccessoryProductMapper productMapper, ObjectMapper json, StoreAccessorySelectionSnapshot selectionSnapshots, StoreAccessorySalePriceService salePrices, AccessoryOperationLogService operationLogs) {
    this.salePrices = salePrices;
    this.operationLogs = operationLogs;
    this.jdbc = jdbc;
    this.scopes = scopes;
    this.products = products;
    this.productMapper = productMapper;
    this.json = json;
    this.selectionSnapshots = selectionSnapshots;
    this.logReader = new StoreAccessoryLogReader(jdbc, scopes, selectionSnapshots);
  }

  public record PoolCategory(Long id, Long parentId, String name) {}

  public List<PoolCategory> listCategories() {
    scopes.require();
    return jdbc.query("""
        SELECT id, parent_id, name FROM product_categories
        WHERE deleted_at IS NULL AND scope = 'accessory' AND tenant_id IS NULL AND status = 'enabled'
        ORDER BY sort_order, id
        """, (row, index) -> new PoolCategory(row.getLong("id"),
            row.getObject("parent_id", Long.class), row.getString("name")));
  }

  public List<PoolCategory> poolCategories() {
    scopes.require();
    return jdbc.query("""
        SELECT id, parent_id, name FROM product_categories
        WHERE deleted_at IS NULL AND scope = 'accessory' AND tenant_id IS NULL
        ORDER BY sort_order, id
        """, (row, index) -> new PoolCategory(row.getLong("id"),
            row.getObject("parent_id", Long.class), row.getString("name")));
  }

  public List<PoolProduct> pool() {
    var store = scopes.require();
    List<Map<String, Object>> rows = jdbc.queryForList("""
        SELECT product.id, product.name, product.sku, IF(product.inventory_opened,product.total_stock,0) AS total_stock,
          product.category_id
        FROM accessory_products product
        WHERE product.source_status = 'selling' AND product.supply_sold_out=FALSE
          AND EXISTS(SELECT 1 FROM accessory_product_variants v WHERE v.accessory_product_id=product.id
              AND v.spec_deleted=FALSE AND ((v.inventory_opened AND v.stock>0) OR v.allow_oversell=TRUE))
          AND NOT EXISTS (SELECT 1 FROM store_accessory_products selected
            WHERE selected.store_id = ? AND selected.accessory_product_id = product.id
)
        ORDER BY product.created_at DESC, product.id DESC
        """, store.storeId());
    if (rows.isEmpty()) {
      return List.of();
    }
    List<Long> ids = rows.stream().map(row -> number(row.get("id"))).toList();
    Map<Long, AccessoryProduct> details = products.withListDetails(
        productMapper.selectBatchIds(ids)).stream()
        .collect(java.util.stream.Collectors.toMap(AccessoryProduct::getId, product -> product));
    String storeLevelName = store.storeLevelId() == null ? null
        : namesById("store_levels", List.of(store.storeLevelId())).get(store.storeLevelId());
    return rows.stream().map(row -> {
      Long id = number(row.get("id"));
      AccessoryProduct detailed = details.get(id);
      if (detailed == null) {
        throw new IllegalArgumentException("来源商品不存在");
      }
      return new PoolProduct(id, (String) row.get("name"), (String) row.get("sku"),
          ((Number) row.get("total_stock")).intValue(), detailed.getMainImageUrl(),
          number(row.get("category_id")),
          priceBound(detailed, sku -> guidePrice(detailed, sku.getId()), false),
          priceBound(detailed, sku -> guidePrice(detailed, sku.getId()), true),
          priceBound(detailed, sku -> partnerPrice(store, detailed, sku.getId()), false),
          priceBound(detailed, sku -> partnerPrice(store, detailed, sku.getId()), true), storeLevelName);
    }).toList();
  }

  private BigDecimal priceBound(AccessoryProduct product,
      Function<AccessoryProductVariant, BigDecimal> price, boolean maximum) {
    var values = (product.getVariants() == null ? List.<AccessoryProductVariant>of()
        : product.getVariants()).stream().map(price).filter(Objects::nonNull);
    return (maximum ? values.max(BigDecimal::compareTo) : values.min(BigDecimal::compareTo))
        .orElse(null);
  }

  public PoolDetail poolDetail(Long id) {
    var store = scopes.require();
    Long available = jdbc.queryForObject("""
        SELECT COUNT(*) FROM accessory_products product
        WHERE product.id = ? AND product.source_status = 'selling' AND product.supply_sold_out=FALSE
          AND EXISTS(SELECT 1 FROM accessory_product_variants v WHERE v.accessory_product_id=product.id
              AND v.spec_deleted=FALSE AND ((v.inventory_opened AND v.stock>0) OR v.allow_oversell=TRUE))
          AND NOT EXISTS (SELECT 1 FROM store_accessory_products selected
            WHERE selected.store_id = ? AND selected.accessory_product_id = product.id
)
        """, Long.class, id, store.storeId());
    if (available == null || available == 0) {
      throw new IllegalArgumentException("商品不存在或不可挑选");
    }
    return selectionCenterDetail(id);
  }

  /** Read-only shared catalog projection; callers enforce center access and scope. */
  public PoolDetail selectionCenterDetail(Long id) {
    var store = scopes.require();
    if (!StoreSupply.listed(source(id, false))) throw new IllegalArgumentException("商品当前不可用");
    AccessoryProduct product = publicProduct(id);
    List<PoolSku> skus = (product.getVariants() == null ? List.<AccessoryProductVariant>of()
        : product.getVariants()).stream().map(sku -> new PoolSku(sku.getId(),
            sku.getVariantLabel(), sku.getStock(), guidePrice(product, sku.getId()),
            partnerPrice(store, product, sku.getId()), sku.getDisplayMode(),
            sku.getSalesAttributes(), sku.getMaterial(), sku.getLengthValue(),
            sku.getColor(), sku.getSizeValue(), sku.getSpecGroupIds())).toList();
    return poolDetail(store, product, skus, product.getAttributeTemplateSnapshot() == null ? poolAttributeNames(skus) : Map.of());
  }

  // StoreSelectionCatalog proves ownership before requesting metadata from an existing selection.
  PoolDetail selectionCenterMetadata(Long id, List<String> salesKeys, boolean fromBasket) {
    var store = scopes.require();
    var product = productMapper.selectById(id);
    if (product == null || (!fromBasket &&
        !StoreSupply.listed(source(id, false)))) {
      throw new IllegalArgumentException("商品当前不可用");
    }
    products.attachCatalogContent(product, fromBasket);
    return poolDetail(store, product, List.of(),
        product.getAttributeTemplateSnapshot() == null ? attributeNamesForKeys(salesKeys) : Map.of());
  }

  private PoolDetail poolDetail(CityPartnerStoreScope.Store store, AccessoryProduct product, List<PoolSku> skus,
      Map<String, String> legacyAttributeNames) {
    String categoryName = poolCategoryPath(product.getCategoryId());
    return new PoolDetail(product.getId(), product.getName(), product.getSku(), product.getTotalStock(),
        product.getMainImageUrl(), product.getMainImageUrls() == null ? List.of()
            : product.getMainImageUrls(), product.getVideoUrl(), product.getDetail(),
        categoryName, product.getAttributeDisplayOrder(), product.getAttributes() == null ? List.of()
            : product.getAttributes(), product.getSpecDimensions() == null ? List.of()
            : product.getSpecDimensions(), skus, product.getAttributeTemplateSnapshot() == null ? legacyAttributeNames : ProductAttributeVersionService.names(product.getAttributeTemplateSnapshot()),
        store.storeLevelId() == null ? null
            : namesById("store_levels", List.of(store.storeLevelId())).get(store.storeLevelId()));
  }

  private String poolCategoryPath(Long categoryId) {
    List<String> names = new ArrayList<>();
    java.util.Set<Long> visited = new java.util.HashSet<>();
    Long current = categoryId;
    while (current != null && current != 0 && visited.add(current)) {
      List<Map<String, Object>> rows = jdbc.queryForList("""
          SELECT name, parent_id FROM product_categories
          WHERE id = ? AND scope = 'accessory' AND tenant_id IS NULL
          """, current);
      if (rows.isEmpty()) {
        names.addFirst("历史上级类目已不可用");
        break;
      }
      names.addFirst((String) rows.getFirst().get("name"));
      current = number(rows.getFirst().get("parent_id"));
    }
    return names.isEmpty() ? null : String.join(" / ", names);
  }

  private Map<Long, String> categoryPaths() {
    Map<Long, Map<String, Object>> categories = new LinkedHashMap<>();
    jdbc.queryForList("SELECT id,name,parent_id FROM product_categories WHERE scope='accessory' AND tenant_id IS NULL")
        .forEach(row -> categories.put(number(row.get("id")), row));
    Map<Long, String> paths = new LinkedHashMap<>();
    for (Long id : categories.keySet()) {
      List<String> names = new ArrayList<>();
      java.util.Set<Long> visited = new java.util.HashSet<>();
      Long current = id;
      while (current != null && current != 0 && visited.add(current)) {
        Map<String, Object> category = categories.get(current);
        if (category == null) {
          names.addFirst("历史上级类目已不可用");
          break;
        }
        names.addFirst((String) category.get("name"));
        current = number(category.get("parent_id"));
      }
      paths.put(id, String.join(" / ", names));
    }
    return paths;
  }

  private Map<String, String> poolAttributeNames(List<PoolSku> skus) {
    return attributeNamesForKeys(skus.stream().filter(sku -> sku.salesAttributes() != null)
        .flatMap(sku -> sku.salesAttributes().keySet().stream()).toList());
  }

  private Map<String, String> attributeNamesForKeys(List<String> keys) {
    List<Long> ids = keys.stream()
        .filter(key -> key.matches("attribute_[0-9]{1,18}"))
        .map(key -> Long.valueOf(key.substring("attribute_".length()))).distinct().toList();
    if (ids.isEmpty()) { return Map.of(); }
    Map<String, String> names = new LinkedHashMap<>();
    queryByIds("SELECT id, name FROM product_attributes WHERE scope IN ('shared', 'accessory') AND id IN (", ids)
        .forEach(row -> names.put("attribute_" + number(row.get("id")), (String) row.get("name")));
    return names;
  }

  private enum ViewUse { STORE, BUNDLE, CASHIER }

  public List<ProductView> list() {
    return readListings(null, ViewUse.STORE);
  }

  public List<ProductView> bundleListings(java.util.Set<Long> productIds) {
    return readListings(productIds, ViewUse.BUNDLE);
  }

  List<ProductView> cashierListings(java.util.Set<Long> productIds) {
    return readListings(productIds, ViewUse.CASHIER);
  }

  private List<ProductView> readListings(java.util.Set<Long> productIds, ViewUse use) {
    var store = scopes.require();
    if (productIds != null && productIds.isEmpty()) return List.of();
    var args = new java.util.ArrayList<Object>(List.of(store.tenantId(), store.storeId()));
    String idFilter = "";
    if (productIds != null) {
      idFilter = " AND listing.accessory_product_id IN (" + String.join(",", Collections.nCopies(productIds.size(), "?")) + ")";
      args.addAll(productIds);
    }
    List<Map<String, Object>> listings = jdbc.queryForList("""
        SELECT listing.*, creator.display_name AS created_by_name, activity.occurred_at AS state_operated_at, CASE WHEN activity.operator_account_id IS NOT NULL THEN COALESCE(state_actor.display_name,'账号已不可用') WHEN activity.operator_client_code='system' THEN '系统' ELSE NULL END AS state_operator_name, activity.state AS activity_state, activity.operator_client_code AS state_operator_client_code, activity.warehouse_entry_type, activity.warehouse_entry_reason, activity.warehouse_entry_detail
        FROM store_accessory_products listing
        LEFT JOIN accounts creator ON creator.id=listing.selected_by_account_id
        LEFT JOIN product_state_activity activity ON activity.kind='store-accessory' AND activity.business_client_code='store' AND activity.store_id=listing.store_id AND activity.record_id=listing.accessory_product_id
        LEFT JOIN accounts state_actor ON state_actor.id=activity.operator_account_id
        JOIN accessory_products product ON product.id = listing.accessory_product_id
        WHERE listing.tenant_id = ? AND listing.store_id = ?
        """ + idFilter + " ORDER BY listing.created_at DESC, listing.accessory_product_id DESC", args.toArray());
    if (listings.isEmpty()) { return List.of(); }
    return listViews(store, listings, use, false);
  }

  public ProductView detail(Long id) {
    var store = scopes.require();
    return view(store, listing(store, id, false), false);
  }

  public ProductView bundleDetail(Long id) {
    var store = scopes.require();
    return view(store, listing(store, id, false), true);
  }

  @Transactional
  public List<ProductView> select(List<Long> productIds) {
    return select(productIds, false);
  }

  @Transactional
  void selectFromCenter(Long productId) {
    select(List.of(productId), true);
  }

  private List<ProductView> select(List<Long> productIds, boolean fromCenter) {
    var store = scopes.require();
    if (productIds == null || productIds.isEmpty() || productIds.size() > 100
        || productIds.stream().anyMatch(Objects::isNull)
        || productIds.stream().distinct().count() != productIds.size()) {
      throw new IllegalArgumentException("请选择有效的商品，单次最多 100 件");
    }
    List<ProductView> selected = new ArrayList<>();
    for (Long productId : productIds) {
      Map<String, Object> source = source(productId, true);
      if (!StoreSupply.listed(source)) throw new IllegalArgumentException("商品当前不可用，无法加入门店。");
      var current = publicProduct(productId);
      if (current.getVariants() == null || current.getVariants().isEmpty() || current.getVariants().stream()
          .anyMatch(v -> partnerPrice(store, current, v.getId()) == null || guidePrice(current, v.getId()) == null)) {
        throw new OperationBlockedException("请先完善当前门店级别的商品价格配置");
      }
      Long exists = jdbc.queryForObject("""
          SELECT COUNT(*) FROM store_accessory_products
          WHERE store_id = ? AND accessory_product_id = ?
          """, Long.class, store.storeId(), productId);
      if (exists != null && exists > 0) {
        throw new IllegalArgumentException("本店已存在该商品，请先彻底删除旧记录后再重新选择");
      }
      Map<String, Object> snapshot = selectionSnapshots.capture(
          fromCenter ? selectionCenterDetail(productId) : poolDetail(productId), store.storeLevelId());
      jdbc.update("""
          INSERT INTO store_accessory_products
            (tenant_id, store_id, accessory_product_id, status, selected_by_account_id, selection_generation, edit_version)
          VALUES (?, ?, ?, 'warehouse', ?, ?, ?)
          """, store.tenantId(), store.storeId(), productId, store.accountId(), source.get("selection_generation"), java.util.UUID.randomUUID().toString());
      Long logId = log(store, productId, (String) source.get("name"), "SELECT", StoreSelectionService.WAREHOUSE_LOG_SUMMARY,
          null, "warehouse", snapshot);
      selectionSnapshots.retain(logId, snapshot);
      selected.add(detail(productId));
    }
    return selected;
  }

  @Transactional
  public ProductView changeStatus(Long id, String target, String reason, String detail) {
    return changeStatus(id, target, reason, detail, null);
  }

  @Transactional
  public ProductView changeStatus(Long id, String target, String reason, String detail, String expectedVersion) {
    var store = scopes.require();
    Map<String, Object> listing = listing(store, id, false);
    Map<String, Object> source = source(number(listing.get("accessory_product_id")), true);
    if ("selling".equals(target)) { salePrices.lockCategories(store.storeId()); }
    listing = listing(store, id, true);
    StoreProductEditVersion.verify(listing, expectedVersion);
    String current = (String) listing.get("status");
    if ("purged".equals(target)) {
      return purge(store, listing, source);
    }
    checkTransition(store, id, listing, source, target);
    if ("offShelf".equals(target) && (reason == null || reason.isBlank())) {
      throw new IllegalArgumentException("请选择下架原因");
    }
    if (reason != null && reason.length() > 80 || detail != null && detail.length() > 500) {
      throw new IllegalArgumentException("下架说明超出长度限制");
    }
    String nextState = "offShelf".equals(target) ? "warehouse" : target;
    jdbc.update("""
        UPDATE store_accessory_products
        SET status = ?
        WHERE accessory_product_id = ? AND tenant_id = ? AND store_id = ?
        """, nextState, id, store.tenantId(), store.storeId());
    String type = switch (target) {
      case "selling" -> "SHELF";
      case "offShelf" -> "OFF_SHELF";
      case "warehouse" -> "RESTORE";
      default -> "DELETE_TO_RECYCLE";
    };
    String summary = switch (target) {
      case "selling" -> "上架商品";
      case "offShelf" -> "下架商品";
      case "warehouse" -> "放回仓库";
      default -> "删除至回收站";
    };
    Map<String, Object> changes = new LinkedHashMap<>();
    changes.put("状态", Map.of("before", current, "after", nextState));
    if ("offShelf".equals(target)) {
      changes.put("下架原因", reason);
      if (detail != null && !detail.isBlank()) { changes.put("详细说明", detail); }
    }
    log(store, id, (String) source.get("name"),
        type, summary, current, nextState, changes);
    return detail(id);
  }

  @Transactional(readOnly = true)
  public void checkShelf(Long id) {
    var store = scopes.require();
    var listing = listing(store, id, false);
    var source = source(number(listing.get("accessory_product_id")), false);
    checkTransition(store, id, listing, source, "selling");
  }

  private void checkTransition(CityPartnerStoreScope.Store store, Long id, Map<String,Object> listing,
      Map<String,Object> source, String target) {
    String current = (String) listing.get("status");
    if (StoreSupply.soldOut(source) && !"recycle".equals(current)) {
      throw new OperationBlockedException("统一库存已售完，不能改变商品状态");
    }
    boolean allowed = switch (current) {
      case "warehouse" -> List.of("selling", "recycle").contains(target);
      case "selling" -> List.of("offShelf", "recycle").contains(target);
      case "recycle" -> "warehouse".equals(target);
      default -> false;
    };
    if (!allowed) {
      throw new OperationBlockedException("当前门店商品状态不允许此操作");
    }
    if ("selling".equals(target)) {
      requireReadyToSell(store, id, source);
    }
  }

  @Transactional
  public List<ProductView> changeStatusBatch(List<Long> ids, String target, String reason, String detail, Map<Long,String> editVersions) {
    List<ProductView> changed = new ArrayList<>();
    for (Long id : ids) { changed.add(changeStatus(id, target, reason, detail, StoreProductEditVersion.forProduct(editVersions, id))); }
    return changed;
  }

  @Transactional
  public void purge(Long id) {
    purge(id, null);
  }

  @Transactional
  public void purge(Long id, String expectedVersion) {
    var store = scopes.require();
    Map<String, Object> listing = listing(store, id, false);
    Map<String, Object> source = source(number(listing.get("accessory_product_id")), true);
    listing = listing(store, id, true);
    StoreProductEditVersion.verify(listing, expectedVersion);
    purge(store, listing, source);
  }

  @Transactional
  public void clearRecycle() {
    var store = scopes.require();
    var recycled = jdbc.queryForList("""
        SELECT listing.accessory_product_id, listing.edit_version FROM store_accessory_products listing
        JOIN accessory_products product ON product.id = listing.accessory_product_id
        WHERE listing.tenant_id = ? AND listing.store_id = ? AND listing.status = 'recycle' AND product.supply_sold_out=FALSE
          AND EXISTS (SELECT 1 FROM accessory_product_variants v WHERE v.accessory_product_id=product.id
            AND v.spec_deleted=FALSE AND ((v.inventory_opened AND v.stock>0) OR v.allow_oversell=TRUE))
        """, store.tenantId(), store.storeId());
    for (var row : recycled) {
      purge(number(row.get("accessory_product_id")), (String) row.get("edit_version"));
    }
  }

  @Transactional
  public void purgeBatch(List<Long> ids, Map<Long,String> editVersions) {
    for (Long id : ids) { purge(id, StoreProductEditVersion.forProduct(editVersions, id)); }
  }

  private ProductView purge(CityPartnerStoreScope.Store store, Map<String, Object> listing,
      Map<String, Object> source) {
    String current = (String) listing.get("status");
    if (!"recycle".equals(current) || StoreSupply.soldOut(source)) {
      throw new IllegalArgumentException("只有本店回收站中的商品可以彻底删除");
    }
    Long productId = number(listing.get("accessory_product_id"));
    log(store, productId, (String) source.get("name"), "PURGE", "彻底删除商品",
        current, "purged", Map.of("状态", Map.of("before", current, "after", "purged")));
    jdbc.update("DELETE FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND store_id=?",
        SPEC_KIND.key, productId, store.storeId());
    jdbc.update("DELETE FROM product_state_activity WHERE kind=? AND business_client_code='store' AND store_id=? AND record_id=?",
        "store-accessory", store.storeId(), productId);
    mediaHistory.releaseStoreProduct("STORE_ACCESSORY_INVALIDATION", store.storeId(), productId);
    jdbc.update("DELETE FROM store_accessory_products WHERE accessory_product_id = ? AND tenant_id = ? AND store_id = ?",
        productId, store.tenantId(), store.storeId());
    return null;
  }

  public List<StoreAccessorySalePriceService.Category> storeCategories() {
    var store = scopes.require();
    return List.copyOf(salePrices.context(store.storeId(), List.of()).categories().values());
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public void setBatchCategory(Long id, Long categoryId, java.util.function.Consumer<String> authorize) {
    setBatchCategory(id, categoryId, null, authorize);
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public void setBatchCategory(Long id, Long categoryId, String expectedVersion, java.util.function.Consumer<String> authorize) {
    var store = scopes.require();
    var listing = listing(store, id, false);
    var source = source(number(listing.get("accessory_product_id")), true);
    salePrices.lockCategories(store.storeId());
    listing = listing(store, id, true);
    StoreProductEditVersion.verify(listing, expectedVersion);
    String status = (String) listing.get("status");
    authorize.accept(StoreSupply.effective(source, status));
    requirePriceEditable(listing, source);
    var context = salePrices.context(store.storeId(), List.of(id));
    salePrices.requireCategory(context, categoryId);
    var product = publicProduct(number(listing.get("accessory_product_id")));
    Long previousCategory = number(listing.get("store_category_id"));
    BigDecimal coefficient = context.coefficient(categoryId);
    var beforeView = detail(id);
    var before = salesEditSnapshot(beforeView, store.storeLevelId());
    specChanges.includeHistoryInLog(before, beforeView.specChanges());
    var variants = product.getVariants() == null ? List.<AccessoryProductVariant>of() : product.getVariants();
    for (var variant : variants) {
      Long sku = variant.getId();
      BigDecimal basePrice = partnerPrice(store, product, sku);
      var previous = context.effective(id, sku, previousCategory, basePrice);
      var price = previous;
      if ("auto".equals(previous.mode())) {
        BigDecimal amount = StoreAccessorySalePriceService.calculate(basePrice, coefficient);
        if (amount != null) {
          requirePrice(amount);
          price = new StoreAccessorySalePriceService.Price(amount, "auto", coefficient);
        }
      }
      if (!price.sameValues(context.prices().get(new StoreAccessorySalePriceService.Key(id, sku)))) {
        salePrices.save(store.storeId(), id, sku, price, store.accountId());
      }
    }
    jdbc.update("UPDATE store_accessory_products SET store_category_id=? WHERE accessory_product_id=? AND tenant_id=? AND store_id=?",
        categoryId, id, store.tenantId(), store.storeId());
    Map<String, Object> changes = new LinkedHashMap<>();
    if (!Objects.equals(previousCategory, categoryId)) {
      changes.put("门店分类", change(context.categoryName(previousCategory), context.categoryName(categoryId)));
    }
    var afterView = detail(id);
    var after = salesEditSnapshot(afterView, store.storeLevelId());
    specChanges.includeHistoryInLog(after, afterView.specChanges());
    before.forEach((field, value) -> {
      if (!Objects.equals(json.valueToTree(value), json.valueToTree(after.get(field)))) {
        changes.put(field, change(value, after.get(field)));
      }
    });
    if (!changes.isEmpty()) {
      operationLogs.retainChangedVariants(before, after, changes);
      log(store, id, product.getName(), "UPDATE", "批量设置分类", status, status, changes);
    }
  }

  public List<StoreAccessorySalePriceService.Category> editCategories(Long id) {
    var store = scopes.require(); listing(store, id, false);
    return List.copyOf(salePrices.context(store.storeId(), List.of()).categories().values());
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public ProductView saveEdit(Long id, Long categoryId, List<SalePriceInput> inputs) {
    return saveEdit(id,categoryId,inputs,null,List.of());
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public ProductView saveEdit(Long id, Long categoryId, List<SalePriceInput> inputs, Long revision, List<Long> removed) {
    return saveEdit(id, categoryId, inputs, revision, removed, null);
  }

  @Transactional(isolation = org.springframework.transaction.annotation.Isolation.READ_COMMITTED)
  public ProductView saveEdit(Long id, Long categoryId, List<SalePriceInput> inputs, Long revision, List<Long> removed, String expectedVersion) {
    var store = scopes.require();
    Map<String, Object> listing = listing(store, id, false);
    Map<String, Object> source = source(number(listing.get("accessory_product_id")), true);
    salePrices.lockCategories(store.storeId());
    listing = listing(store, id, true);
    StoreProductEditVersion.verify(listing, expectedVersion);
    requirePriceEditable(listing, source);
    CatalogSpecChanges.checkRevision(revision,number(listing.get("spec_revision")));
    var beforeView = detail(id);
    var tasks = beforeView.specChanges().stream().filter(task -> !task.handled()).toList();
    var pending = CatalogSpecChanges.pricing(tasks);
    var archives = CatalogSpecChanges.editableRemovals(tasks, removed);
    boolean removalOnly = inputs != null && inputs.isEmpty() && !removed.isEmpty();
    if (removalOnly) categoryId = number(listing.get("store_category_id"));
    var context = salePrices.context(store.storeId(), List.of(id));
    try {
      if (!removalOnly) salePrices.requireCategory(context, categoryId);
    } catch (OperationBlockedException ex) {
      throw new FieldValidationException("storeCategoryId", ex.getMessage(), ex);
    }
    AccessoryProduct product = publicProduct(number(source.get("id")));
    var variants = product.getVariants() == null ? List.<AccessoryProductVariant>of() : product.getVariants();
    var visible = variants.stream().map(AccessoryProductVariant::getId).collect(java.util.stream.Collectors.toSet());
    if (inputs == null || inputs.stream().anyMatch(Objects::isNull)
        || inputs.stream().map(SalePriceInput::skuId).distinct().count() != inputs.size()
        || inputs.stream().anyMatch(input -> !visible.contains(input.skuId()) && !archives.containsKey(input.skuId()))
        || (tasks.isEmpty() && inputs.size() != visible.size())
        || (!tasks.isEmpty() && inputs.isEmpty() && !removalOnly)) {
      throw new IllegalArgumentException(CatalogSpecChanges.STALE);
    }
    Map<String, Object> changes = new LinkedHashMap<>();
    Long previousCategory = number(listing.get("store_category_id"));
    if (!Objects.equals(previousCategory, categoryId)) { changes.put("门店分类", change(context.categoryName(previousCategory), context.categoryName(categoryId))); }
    Map<String, Object> beforeSales = salesEditSnapshot(beforeView, store.storeLevelId());
    if (product.getAttributeDisplayOrder() != null) { beforeSales.put("字段顺序", product.getAttributeDisplayOrder()); }
    boolean salesChanged = false;
    var editedArchives = new LinkedHashMap<Long, ObjectNode>();
    for (var task : tasks) {
      if (removed.contains(task.skuId()) && task.snapshot() instanceof ObjectNode archive) {
        editedArchives.put(task.skuId(), archive);
      }
    }
    Map<Long, StoreAccessorySalePriceService.Price> prepared = new LinkedHashMap<>();
    for (SalePriceInput input : inputs) {
      if (!List.of("auto", "manual").contains(Objects.toString(input.priceMode(), ""))) { throw new IllegalArgumentException("商品售价模式不正确"); }
      var archived = archives.get(input.skuId());
      BigDecimal partner;
      StoreAccessorySalePriceService.Price before;
      if (archived == null) {
        partner = partnerPrice(store, product, input.skuId());
        before = context.effective(id, input.skuId(), previousCategory, partner);
      } else {
        partner = CatalogSpecChanges.decimal(archived.snapshot().path("tiers").path(0).path("price"));
        var variant = archived.snapshot().path("variant");
        before = new StoreAccessorySalePriceService.Price(CatalogSpecChanges.decimal(variant.path("salePrice")),
            variant.path("priceMode").asText("manual"), CatalogSpecChanges.decimal(variant.path("saleCoefficient")));
      }
      StoreAccessorySalePriceService.Price next;
      String mode = input.preservePricing() ? before.mode() : input.priceMode();
      if ("auto".equals(mode)) {
        BigDecimal coefficient = context.coefficient(categoryId);
        BigDecimal amount = StoreAccessorySalePriceService.calculate(partner, coefficient);
        if (amount != null) {
          requirePrice(amount);
          next = new StoreAccessorySalePriceService.Price(amount, "auto", coefficient);
        } else if ("auto".equals(before.mode())) {
          if (before.amount() == null && before.coefficient() == null) {
            throw new FieldValidationException("skus." + input.skuId() + ".salePrice", "请输入商品售价");
          }
          next = before;
        } else {
          throw new IllegalArgumentException("价格配置已变化，请刷新后重新填写商品售价");
        }
      } else {
        next = input.preservePricing() ? before : new StoreAccessorySalePriceService.Price(input.salePrice(), "manual", input.saleCoefficient());
        boolean carryOnCategoryChange = !Objects.equals(previousCategory, categoryId) && before.sameValues(next);
        if (next.amount() != null) {
          requireEditablePrice(next.amount(), input.skuId(), "salePrice");
        } else if (!carryOnCategoryChange) {
          throw new FieldValidationException("skus." + input.skuId() + ".salePrice", "请输入商品售价");
        }
        if (next.coefficient() != null) {
          requireEditablePrice(next.coefficient(), input.skuId(), "saleCoefficient");
        } else if (!carryOnCategoryChange) {
          throw new FieldValidationException("skus." + input.skuId() + ".saleCoefficient", "请输入系数");
        }
      }
      if (pending.contains(input.skuId()) && (next.amount() == null || next.coefficient() == null)) {
        throw new FieldValidationException("skus." + input.skuId() + ".salePrice","请完善商品售价和系数");
      }
      boolean changed = !before.sameValues(next);
      salesChanged |= changed;
      if (archived == null) {
        prepared.put(input.skuId(), next);
      } else if (changed) {
        ObjectNode updatedArchive = archived.snapshot().deepCopy();
        var variant = (ObjectNode) updatedArchive.get("variant");
        variant.put("salePrice", next.amount());
        variant.put("saleCoefficient", next.coefficient());
        variant.put("priceMode", next.mode());
        editedArchives.put(input.skuId(), updatedArchive);
      }
    }
    var confirmed = new LinkedHashSet<>(prepared.keySet());
    confirmed.retainAll(pending);
    boolean specActivatedOrRemoved = !confirmed.isEmpty() || !removed.isEmpty();
    specChanges.projectEditLog(SPEC_KIND, product.getId(), store.storeId(), beforeSales, beforeView.specChanges(), specActivatedOrRemoved);
    prepared.forEach((skuId, price) -> salePrices.save(store.storeId(), id, skuId, price, store.accountId()));
    specChanges.finishStore(SPEC_KIND,product.getId(),store.storeId(),prepared.keySet(),removed,editedArchives);
    jdbc.update("UPDATE store_accessory_products SET store_category_id=? WHERE accessory_product_id=? AND tenant_id=? AND store_id=?",
        categoryId, id, store.tenantId(), store.storeId());
    ProductView updated = detail(id);
    if (salesChanged || specActivatedOrRemoved) {
      Map<String, Object> afterSales = salesEditSnapshot(updated, store.storeLevelId());
      specChanges.projectEditLog(SPEC_KIND, product.getId(), store.storeId(), afterSales, updated.specChanges(), specActivatedOrRemoved);
      if (product.getAttributeDisplayOrder() != null) { afterSales.put("字段顺序", product.getAttributeDisplayOrder()); }
      addSalesChanges(beforeSales, afterSales, changes, specActivatedOrRemoved);
    }
    if (!changes.isEmpty()) { log(store, id, product.getName(), "UPDATE", "编辑商品", (String) listing.get("status"), (String) listing.get("status"), changes); }
    return updated;
  }

  private void addSalesChanges(Map<String, Object> beforeSales, Map<String, Object> afterSales,
      Map<String, Object> changes, boolean specActivatedOrRemoved) {
    beforeSales.forEach((field, beforeValue) -> {
      if ((specActivatedOrRemoved && "总库存".equals(field))
          || !Objects.equals(json.valueToTree(beforeValue), json.valueToTree(afterSales.get(field)))) {
        changes.put(field, change(beforeValue, afterSales.get(field)));
      }
    });
    operationLogs.retainChangedVariants(beforeSales, afterSales, changes, specActivatedOrRemoved);
    if (afterSales.containsKey("字段顺序")) { changes.put("字段顺序", change(beforeSales.get("字段顺序"), afterSales.get("字段顺序"))); }
  }

  Map<Long, Map<String, Object>> categoryPriceSnapshots(CityPartnerStoreScope.Store store,
      List<Map<String, Object>> listings) {
    Map<Long, Map<String, Object>> snapshots = new LinkedHashMap<>();
    for (var view : listViews(store, listings, ViewUse.STORE, true)) {
      var snapshot = salesEditSnapshot(view, store.storeLevelId());
      if (view.attributeDisplayOrder() != null) snapshot.put("字段顺序", view.attributeDisplayOrder());
      specChanges.projectEditLog(SPEC_KIND, view.productId(), store.storeId(), snapshot, view.specChanges(), false);
      snapshots.put(view.productId(), snapshot);
    }
    return snapshots;
  }

  void logCategoryPrice(CityPartnerStoreScope.Store store, Long id, String name, String status,
      Map<String, Object> before, Map<String, Object> after) {
    Map<String, Object> changes = new LinkedHashMap<>();
    addSalesChanges(before, after, changes, false);
    log(store, id, name, "UPDATE", StoreCategoryPriceLog.SUMMARY, status, status, changes);
  }

  private static Map<String, Object> salesEditSnapshot(ProductView product, Long levelId) {
    Map<String, Object> snapshot = new LinkedHashMap<>();
    snapshot.put("规格维度", product.specDimensions());
    snapshot.put("销售属性名称", product.attributeNames());
    snapshot.put("销售规格", product.skus().stream().map(sku -> {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("skuId", sku.skuId()); row.put("variantLabel", sku.label());
      row.put("stock", sku.stock()); row.put("displayMode", sku.displayMode());
      row.put("salesAttributes", sku.salesAttributes());
      if (sku.specGroupIds() != null) row.put("specGroupIds", sku.specGroupIds());
      row.put("salePrice", sku.salePrice()); row.put("saleCoefficient", sku.saleCoefficient());
      row.put("priceMode", sku.priceMode());
      return row;
    }).toList());
    snapshot.put("指导价", product.skus().stream().map(sku -> {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("skuId", sku.skuId()); row.put("price", sku.guidePrice()); return row;
    }).toList());
    snapshot.put("层级价格", levelId == null ? List.of() : product.skus().stream().map(sku -> {
      Map<String, Object> row = new LinkedHashMap<>();
      row.put("skuId", sku.skuId()); row.put("price", sku.costPrice());
      row.put("storeLevelId", levelId); row.put("storeLevelName", product.storeLevelName()); return row;
    }).toList());
    return snapshot;
  }

  private static Map<String, Object> change(Object before, Object after) {
    Map<String, Object> result = new LinkedHashMap<>(); result.put("before", before); result.put("after", after); return result;
  }

  public List<LogEntry> logs() {
    return logReader.logs();
  }

  public LogPage logPage(String keyword, String operationType, String operatorName,
      String startDate, String endDate, int requestedPage, int requestedSize) {
    return logReader.logPage(keyword, operationType, operatorName,
        startDate, endDate, requestedPage, requestedSize);
  }

  public LogEntry logDetail(Long id) {
    var log = logReader.logDetail(id);
    if (!"UPDATE".equals(log.operationType())) return log;
    String changes = specChanges.withPreviousStoreRemovals(SPEC_KIND, id, log.changeDetails());
    if (Objects.equals(changes, log.changeDetails())) return log;
    return new LogEntry(log.id(), log.productId(), log.productName(),
        log.operationType(), log.operationSummary(), log.beforeStatus(), log.afterStatus(),
        selectionSnapshots.withoutSupplier(changes), log.operatorName(), log.operatedAt());
  }

  private List<ProductView> listViews(CityPartnerStoreScope.Store store,
      List<Map<String, Object>> listings, ViewUse use, boolean includeHistory) {
    List<Long> productIds = listings.stream()
        .map(listing -> number(listing.get("accessory_product_id"))).distinct().toList();
    Map<Long, AccessoryProduct> productById = new LinkedHashMap<>();
    products.withListDetails(productMapper.selectBatchIds(productIds))
        .forEach(product -> productById.put(product.getId(), product));
    Map<Long, Map<String, Object>> sourceById = new LinkedHashMap<>();
    queryByIds(StoreSupply.projection("accessory") + " WHERE p.id IN (", productIds)
        .forEach(source -> sourceById.put(number(source.get("id")), source));
    Map<Long, String> categoryNames = categoryPaths();
    Map<String, String> attributeNames = attributeNamesForKeys(productById.values().stream()
        .filter(product -> product.getVariants() != null).flatMap(product -> product.getVariants().stream())
        .filter(variant -> variant.getSalesAttributes() != null)
        .flatMap(variant -> variant.getSalesAttributes().keySet().stream()).toList());
    String storeLevelName = store.storeLevelId() == null ? null
        : namesById("store_levels", List.of(store.storeLevelId())).get(store.storeLevelId());
    var pricing = salePrices.context(store.storeId(), productIds);
    var listingTasks = specChanges.tasks(SPEC_KIND, productIds, List.of(store.storeId()), includeHistory);
    return listings.stream().map(listing -> {
      Long productId = number(listing.get("accessory_product_id"));
      AccessoryProduct product = productById.get(productId);
      if (product == null) { throw new IllegalArgumentException("来源商品不存在"); }
      Map<String, Object> source = sourceById.get(productId);
      if (source == null) { throw new IllegalArgumentException("来源商品不存在"); }
      return renderView(listing, product, source,
          product.getCategoryId() == null ? null : categoryNames.get(product.getCategoryId()),
          attributeNames, storeLevelName, pricing,
          listingTasks.getOrDefault(new CatalogSpecChanges.Owner(product.getId(),store.storeId()),List.of()),
          variant -> skuPrice(store, listing, product, variant, pricing), use);
    }).toList();
  }

  private List<Map<String, Object>> queryByIds(String sqlPrefix, List<Long> ids) {
    String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
    return jdbc.queryForList(sqlPrefix + placeholders + ")", ids.toArray());
  }

  private Map<Long, String> namesById(String table, List<Long> ids) {
    if (ids.isEmpty()) { return Map.of(); }
    Map<Long, String> names = new LinkedHashMap<>();
    queryByIds("SELECT id, name FROM " + table + " WHERE id IN (", ids)
        .forEach(row -> names.put(number(row.get("id")), (String) row.get("name")));
    return names;
  }

  private ProductView view(CityPartnerStoreScope.Store store, Map<String, Object> listing,
      boolean forBundle) {

    Long productId = number(listing.get("accessory_product_id"));
    AccessoryProduct product = publicProduct(productId);
    Map<String, Object> source = source(productId, false);
    String categoryName = categoryPaths().get(product.getCategoryId());
    Map<String, String> attributeNames = attributeNamesForKeys(product.getVariants() == null ? List.of()
        : product.getVariants().stream().filter(variant -> variant.getSalesAttributes() != null)
            .flatMap(variant -> variant.getSalesAttributes().keySet().stream()).toList());
    String storeLevelName = store.storeLevelId() == null ? null
        : namesById("store_levels", List.of(store.storeLevelId())).get(store.storeLevelId());
    var pricing = salePrices.context(store.storeId(), List.of(productId));
    return renderView(listing, product, source, categoryName, attributeNames, storeLevelName, pricing,
        specChanges.editorTasks(SPEC_KIND,productId,store.storeId()),
        variant -> skuPrice(store, listing, product, variant, pricing), forBundle ? ViewUse.BUNDLE : ViewUse.STORE);
  }

  private ProductView renderView(Map<String, Object> listing, AccessoryProduct product,
      Map<String, Object> source, String categoryName, Map<String, String> attributeNames,
      String storeLevelName, StoreAccessorySalePriceService.Context pricing, List<CatalogSpecChanges.Task> tasks,
      Function<AccessoryProductVariant, SkuPrice> priceForVariant, ViewUse use) {
    Long productId = number(listing.get("accessory_product_id"));
    String status = (String) listing.get("status");
    String effective = StoreSupply.effective(source, status);
    var variants = Objects.requireNonNullElse(product.getVariants(), List.<AccessoryProductVariant>of());
    var dimensions = product.getSpecDimensions();
    Integer totalStock = product.getTotalStock();
    if (use != ViewUse.STORE) {
      variants = CatalogSpecChanges.confirmedStoreVariants(variants, tasks);
      dimensions = CatalogSpecChanges.visibleDimensions(dimensions, variants,
          (dim, values) -> new AccessorySpecDimension(dim.key(), dim.name(), values));
      totalStock = Math.min(stock(source), CatalogSpecChanges.stockOf(variants));
    }
    List<SkuPrice> prices = variants.stream().map(priceForVariant)
        .filter(sku -> use != ViewUse.BUNDLE || sku.available()).toList();
    var pending = CatalogSpecChanges.pricing(tasks);
    boolean ready = prices.stream().anyMatch(sku -> !pending.contains(sku.skuId()) && sku.available());
    boolean blocked = !StoreSupply.listed(source);
    if ("selling".equals(effective) && !ready) effective = "warehouse";
    if (use == ViewUse.CASHIER && !ready && StoreStockSaleReader.listedAtSource(status, source)
        && prices.stream().anyMatch(sku -> sku.priced() && !sku.available())) {
      // Keep an entirely out-of-stock listing visible. No such SKU can pass the order filter.
      effective = "selling";
    }
    Map<String, String> versionNames = product.getAttributeTemplateSnapshot() == null ? attributeNames : ProductAttributeVersionService.names(product.getAttributeTemplateSnapshot());
    if (!List.of("warehouse", "selling").contains(effective)) {
      tasks = use != ViewUse.STORE ? CatalogSpecChanges.pendingRemovals(tasks) : List.of();
    }
    Long storeCategory = number(listing.get("store_category_id"));
    return new ProductView(productId, (String) listing.get("edit_version"), product.getName(), product.getSku(),
        status, effective, blocked, blocked ? StoreSelectionCatalog.unavailableReason(source) : null, totalStock, product.getMainImageUrl(),
        product.getMainImageUrls() == null ? List.of() : product.getMainImageUrls(), product.getVideoUrl(),
        product.getDetail(), product.getCategoryId(), categoryName, product.getAttributeDisplayOrder(),
        product.getAttributes() == null ? List.of() : product.getAttributes(), dimensions,
        prices, (String) listing.get("created_by_name"), timestamp(listing.get("created_at")),
        versionNames.entrySet().stream().filter(entry -> prices.stream()
            .anyMatch(sku -> sku.salesAttributes() != null && sku.salesAttributes().containsKey(entry.getKey())))
            .collect(java.util.stream.Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue)), storeLevelName, number(listing.get("store_category_id")),
        pricing.categoryName(number(listing.get("store_category_id"))), pricing.coefficient(number(listing.get("store_category_id"))),
        effective.equals(listing.get("activity_state")) ? (String) listing.get("state_operator_name") : null,
        effective.equals(listing.get("activity_state")) ? timestamp(listing.get("state_operated_at")) : null,

        "warehouse".equals(effective) ? WarehouseEntryInformation.currentType((String)listing.get("warehouse_entry_type"),"store") : null,
        "warehouse".equals(effective) ? (String)listing.get("warehouse_entry_reason") : null,
        "warehouse".equals(effective) ? (String)listing.get("warehouse_entry_detail") : null,
        ProductUpstreamState.forStore(source), number(listing.get("spec_revision")),
        CatalogSpecChanges.followPendingStoreRemovalPrices(tasks, pricing.coefficient(storeCategory)),
        WarehouseEntryInformation.returnedToStoreWarehouse(status, listing));
  }

  private SkuPrice skuPrice(CityPartnerStoreScope.Store store, Map<String, Object> listing,
      AccessoryProduct product, AccessoryProductVariant variant, StoreAccessorySalePriceService.Context pricing) {
    BigDecimal partner = partnerPrice(store, product, variant.getId());
    var price = pricing.effective(product.getId(), variant.getId(), number(listing.get("store_category_id")), partner);
    return skuPriceView(variant, partner, guidePrice(product, variant.getId()), price);
  }

  private BigDecimal partnerPrice(CityPartnerStoreScope.Store store,
      AccessoryProduct product, Long skuId) {
    return product.getMarkupPrices() == null ? null : product.getMarkupPrices().stream()
        .filter(price -> Objects.equals(price.getSkuId(), skuId)
            && Objects.equals(price.getStoreLevelId(), store.storeLevelId()))
        .map(AccessoryProductPrice::getPrice).findFirst().orElse(null);
  }

  private BigDecimal guidePrice(AccessoryProduct product, Long skuId) {
    return product.getGuidePrices() == null ? null : product.getGuidePrices().stream()
        .filter(price -> Objects.equals(price.getSkuId(), skuId))
        .map(AccessoryProductGuidePrice::getPrice).findFirst().orElse(null);
  }

  private SkuPrice skuPriceView(AccessoryProductVariant variant, BigDecimal cost,
      BigDecimal operationsGuide, StoreAccessorySalePriceService.Price price) {
    return new SkuPrice(variant.getId(), variant.getVariantLabel(), variant.getStock(), cost,
        operationsGuide, price.amount(), price.mode(), price.coefficient(), variant.getDisplayMode(), variant.getSalesAttributes(),
        variant.getMaterial(), variant.getLengthValue(), variant.getColor(), variant.getSizeValue(), variant.getSpecGroupIds(), variant.getSpecImage(), Boolean.TRUE.equals(variant.getAllowOversell()));
  }

  private AccessoryProduct publicProduct(Long productId) {
    AccessoryProduct product = productMapper.selectById(productId);
    if (product == null) { throw new IllegalArgumentException("来源商品不存在"); }
    // Product selection and reads are scoped by CityPartnerStoreScope and the store listing;
    // AccessoryProductService.getById checks the platform creator and rejects store self-scope.
    return products.forStoreCatalog(List.of(products.withDetails(product))).getFirst();
  }

  private void requireReadyToSell(CityPartnerStoreScope.Store store, Long productId,
      Map<String, Object> source) {
    if (StoreSupply.soldOut(source)) throw new OperationBlockedException("统一库存已售完，不能上架");
    if (!StoreSupply.listed(source)) throw new OperationBlockedException("供应链商品未上架，不能上架");
    ProductView view = view(store, listing(store, productId, false), false);
    boolean missingPrices = !CatalogSpecChanges.pricing(view.specChanges()).isEmpty() || view.skus().stream().anyMatch(sku -> sku.salePrice() == null || sku.saleCoefficient() == null);
    var categoryContext = salePrices.context(store.storeId(), List.of(productId));
    try {
      salePrices.requireCategory(categoryContext, view.storeCategoryId());
    } catch (OperationBlockedException blocked) {
      if (missingPrices) throw new OperationBlockedException("请先选择门店分类并完善商品售价后再上架");
      if (view.storeCategoryId() == null) throw new OperationBlockedException("请先选择门店分类后再上架");
      throw blocked;
    }
    List<SkuPrice> sellableSkus = view.skus().stream()
        .filter(sku -> sku.allowOversell() || sku.stock() != null && sku.stock() > 0).toList();
    if (sellableSkus.isEmpty() || sellableSkus.stream().anyMatch(sku ->
        sku.costPrice() == null || sku.guidePrice() == null)) {
      throw new OperationBlockedException("请先完善每条可售规格的成本价和指导价");
    }
    if (missingPrices) throw new OperationBlockedException("请先完善商品售价后再上架");
  }

  private void requirePriceEditable(Map<String, Object> listing, Map<String, Object> source) {
    if (!List.of("warehouse", "selling").contains(listing.get("status"))
        || StoreSupply.soldOut(source)) {
      throw new IllegalArgumentException("当前商品只能查看价格，不能修改");
    }
  }

  private Map<String, Object> listing(CityPartnerStoreScope.Store store, Long id, boolean lock) {
    List<Map<String, Object>> rows = jdbc.queryForList("""
        SELECT listing.*, creator.display_name AS created_by_name, activity.occurred_at AS state_operated_at, CASE WHEN activity.operator_account_id IS NOT NULL THEN COALESCE(state_actor.display_name,'账号已不可用') WHEN activity.operator_client_code='system' THEN '系统' ELSE NULL END AS state_operator_name, activity.state AS activity_state, activity.operator_client_code AS state_operator_client_code, activity.warehouse_entry_type, activity.warehouse_entry_reason, activity.warehouse_entry_detail
        FROM store_accessory_products listing
        LEFT JOIN accounts creator ON creator.id=listing.selected_by_account_id
        LEFT JOIN product_state_activity activity ON activity.kind='store-accessory' AND activity.business_client_code='store' AND activity.store_id=listing.store_id AND activity.record_id=listing.accessory_product_id
        LEFT JOIN accounts state_actor ON state_actor.id=activity.operator_account_id
        JOIN accessory_products product ON product.id = listing.accessory_product_id
        WHERE listing.accessory_product_id = ? AND listing.tenant_id = ? AND listing.store_id = ?
        """ + (lock ? " FOR UPDATE" : ""), id, store.tenantId(), store.storeId());
    if (rows.isEmpty()) { throw new IllegalArgumentException("本门店商品不存在或不可访问"); }
    return rows.getFirst();
  }

  private Map<String, Object> source(Long id, boolean lock) {
    List<Map<String, Object>> rows = jdbc.queryForList(StoreSupply.projection("accessory") + " WHERE p.id = ?"
        + (lock ? " FOR UPDATE" : ""), id);
    if (rows.isEmpty()) { throw new IllegalArgumentException("来源商品不存在"); }
    return rows.getFirst();
  }


  private static boolean flag(Object value) {
    return Boolean.TRUE.equals(value) || value instanceof Number number && number.intValue() != 0;
  }

  private static int stock(Map<String, Object> source) {
    Object value = SupplyAvailability.total(source);
    return value instanceof Number number ? number.intValue() : 0;
  }

  private static Long number(Object value) {
    return value instanceof Number number ? number.longValue() : null;
  }

  private static LocalDateTime timestamp(Object value) {
    if (value instanceof LocalDateTime time) { return time; }
    return value instanceof Timestamp time ? time.toLocalDateTime() : null;
  }

  private static void requireEditablePrice(BigDecimal price, Long skuId, String field) {
    try {
      requirePrice(price);
    } catch (IllegalArgumentException ex) {
      throw new FieldValidationException("skus." + skuId + "." + field, ex.getMessage(), ex);
    }
  }

  private static void requirePrice(BigDecimal price) {
    if (price == null || price.scale() > 2 || price.signum() < 0 || price.compareTo(new BigDecimal("9999999999.99")) > 0) {
      throw new IllegalArgumentException("请输入正确的价格");
    }
  }

  private Long log(CityPartnerStoreScope.Store store, Long productId,
      String name, String type, String summary, String before, String after,
      Map<String, Object> changes) {
    String serialized;
    try {
      serialized = json.writeValueAsString(changes);
    } catch (JsonProcessingException exception) {
      throw new IllegalStateException("配件操作日志序列化失败", exception);
    }
    jdbc.update("""
        INSERT INTO store_accessory_operation_logs
          (tenant_id, store_id, accessory_product_id, product_name,
           operation_type, operation_summary, before_status, after_status, change_details,
           operator_account_id, operator_name)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, store.tenantId(), store.storeId(), productId, name, type, summary,
        before, after, serialized, store.accountId(), store.operatorName());
    Long logId=jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
    stateActivities.recordStore("store-accessory",store.storeId(),productId,before,after,store.accountId(),"store",type,WarehouseEntryInformation.changedText(changes.get("下架原因")),WarehouseEntryInformation.changedText(changes.get("详细说明")));
    return logId;
  }
}

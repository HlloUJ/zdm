package com.zdm.platform.inventory;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Read-only, store-priced catalog. No upstream cost or other store-level prices escape this projection. */
@Service
public class StoreSelectionCatalog {
  public static final String FINISHED_PERMISSION = "store.finished-stock-management.select";
  public static final String ACCESSORY_PERMISSION = "store.accessory-management.select";
  public record Category(String type, Long id, Long parentId, String name) {}
  public record Product(String type, Long id, String name, Long categoryId, LocalDateTime sourceCreatedAt,
      String imageUrl, BigDecimal priceMin, BigDecimal priceMax, boolean soldOut, boolean addedToStore,
      boolean inSelection, String selectedByName, boolean canAdd, String operationsUnavailableState, List<String> reasons, Long selectionId, LocalDateTime addedAt) {
    public Product { reasons = List.copyOf(reasons); }
  }
  public record Page(@JsonIgnoreProperties("categoryId") List<Product> records, long total, int page, int pageSize) {
    public Page { records = List.copyOf(records); }
  }
  public record Context(String key, String storeName, Map<String, Boolean> maintain) {
    public Context { maintain = Map.copyOf(maintain); }
  }
  public record Detail(Product product, Map<String, Object> information) {
    public Detail { information = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(information)); }
  }
  private record DisplayDimension(String key, String name, List<String> values) {}

  private final JdbcTemplate jdbc;
  private final NamedParameterJdbcTemplate named;
  private final CityPartnerStoreScope scopes;
  private final PermissionGuard guard;
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessory;
  private final CatalogSpecChanges specChanges;
  private final com.zdm.platform.media.MediaAssetService media;
  private final ObjectMapper json;

  public StoreSelectionCatalog(JdbcTemplate jdbc, CityPartnerStoreScope scopes, PermissionGuard guard,
      StoreFinishedProductService finished, StoreAccessoryProductService accessory,
      CatalogSpecChanges specChanges, com.zdm.platform.media.MediaAssetService media, ObjectMapper json) {
    this.jdbc = jdbc;
    this.named = new NamedParameterJdbcTemplate(jdbc);
    this.scopes = scopes;
    this.guard = guard;
    this.finished = finished;
    this.accessory = accessory;
    this.specChanges = specChanges;
    this.media = media;
    this.json = json;
  }

  public CityPartnerStoreScope.Store require(String context) {
    guard.requireAnyPermission(FINISHED_PERMISSION, ACCESSORY_PERMISSION);
    guard.requireDataPermission();
    var store = scopes.require();
    if (context != null && !key(store).equals(context)) {
      throw new org.springframework.security.access.AccessDeniedException("当前身份或门店已变更，请重新打开选品中心");
    }
    return store;
  }

  public static String key(CityPartnerStoreScope.Store store) {
    return store.tenantId() + ":" + store.storeId() + ":" + store.accountId();
  }

  public Context context() {
    var store = require(null);
    String name = jdbc.queryForObject("SELECT name FROM stores WHERE id=? AND tenant_id=?", String.class,
        store.storeId(), store.tenantId());
    return new Context(key(store), name, Map.of("finished", canMaintain("finished"), "accessory", canMaintain("accessory")));
  }

  public boolean canMaintain(String type) {
    return guard.hasPermission("finished".equals(validType(type)) ? FINISHED_PERMISSION : ACCESSORY_PERMISSION);
  }

  public static String validType(String type) {
    if (type == null || !List.of("finished", "accessory").contains(type)) { throw new IllegalArgumentException("商品类型无效"); }
    return type;
  }

  public List<Category> categories(String context) {
    require(context);
    return jdbc.query("SELECT scope,id,parent_id,name FROM product_categories WHERE deleted_at IS NULL AND tenant_id IS NULL"
        + " AND scope IN ('finished','accessory') ORDER BY sort_order,id",
        (r, i) -> new Category(r.getString("scope"), r.getLong("id"), r.getObject("parent_id", Long.class), r.getString("name")));
  }

  // SQL identifiers are selected exclusively from the validated enum, never request text.
  private String sourceSelect(String type, boolean includeCategory) {
    validType(type);
    return "SELECT '" + type + "' AS product_type,p.id,p.name,"
        + (includeCategory ? "p.category_id," : "") + "p.created_at,IF(p.inventory_opened,p.total_stock,0) AS total_stock,p.main_image_media_id,"
        + "p.source_status,p.supply_sold_out," + StoreSupply.available(type, "p") + " AS available_sku,"
        + "EXISTS(SELECT 1 FROM store_" + type + "_products l WHERE l.store_id=:store AND l."
        + type + "_product_id=p.id) AS added_to_store, s.id AS selection_id,s.added_at FROM " + type + "_products p"
        + " LEFT JOIN store_selection_items s ON s.store_id=:store AND s.account_id=:account"
        + " AND s.tenant_id=:tenant AND s.product_type='" + type + "' AND s.product_id=p.id";
  }

  private Map<String, Object> parameters(CityPartnerStoreScope.Store store) {
    Map<String, Object> args = new LinkedHashMap<>();
    args.put("store", store.storeId()); args.put("account", store.accountId()); args.put("tenant", store.tenantId());
    return args;
  }

  @Transactional(readOnly = true)
  public Page products(String context, String keyword, List<String> types, List<String> states,
      String categoryType, Long categoryId, int page, int pageSize) {
    var store = require(context);
    validatePage(page, pageSize, List.of(5, 10, 20, 40));
    var args = parameters(store);
    String source;
    if (categoryId != null) {
      validType(categoryType);
      List<Category> tree = categories(context).stream().filter(c -> c.type().equals(categoryType)).toList();
      if (tree.stream().noneMatch(c -> c.id().equals(categoryId))) { throw new IllegalArgumentException("商品分类无效"); }
      Set<Long> ids = new HashSet<>(Set.of(categoryId));
      boolean changed;
      do { changed = false; for (var c : tree) { if (ids.contains(c.parentId())) { changed |= ids.add(c.id()); } } } while (changed);
      // Filter the matching product table without selecting a category column into either list.
      source = sourceSelect(categoryType, false) + " WHERE p.category_id IN (:categoryIds)";
      args.put("categoryIds", ids);
    } else {
      source = sourceSelect("finished", false) + " UNION ALL " + sourceSelect("accessory", false);
    }
    // Apply source availability before pagination.
    String sql = "SELECT * FROM (" + source
        + ") catalog WHERE source_status='selling' AND supply_sold_out=FALSE AND available_sku=TRUE";
    if (keyword != null && !keyword.isBlank()) {
      // LOCATE is literal substring search: '%' and '_' are not wildcard operators.
      sql += " AND LOCATE(:keyword,name)>0"; args.put("keyword", keyword.trim());
    }
    if (types != null && !types.isEmpty()) {
      types.forEach(StoreSelectionCatalog::validType);
      sql += " AND product_type IN (:types)"; args.put("types", types);
    }
    if (states != null && !states.isEmpty()) {
      if (states.stream().anyMatch(s -> !List.of("added", "unadded").contains(s))) {
        throw new IllegalArgumentException("加入状态无效");
      }
      if (states.stream().distinct().count() == 1) {
        sql += " AND added_to_store=" + (states.contains("added") ? "TRUE" : "FALSE");
      }
    }
    Long total = named.queryForObject("SELECT COUNT(*) FROM (" + sql + ") counted", args, Long.class);
    args.put("limit", pageSize); args.put("offset", ((long) page - 1) * pageSize);
    var rows = named.queryForList(sql + " ORDER BY created_at DESC,product_type ASC,id DESC LIMIT :limit OFFSET :offset", args);
    addColleagueNames(store, "finished", rows);
    addColleagueNames(store, "accessory", rows);
    Map<String, Map<Long, List<CatalogSpecChanges.SelectionSpec>>> specs = new LinkedHashMap<>();
    for (var kind : CatalogSpecChanges.Kind.values()) {
      var ids = rows.stream().filter(row -> kind.key.equals(row.get("product_type")))
          .map(row -> number(row.get("id"))).toList();
      specs.put(kind.key, specChanges.selectionSpecs(kind, ids, store.storeLevelId()));
    }
    return new Page(rows.stream().map(row ->
            displayProduct(row, specs.get(row.get("product_type")).getOrDefault(number(row.get("id")), List.of()))).toList(),
        total == null ? 0 : total, page, pageSize);
  }

  @Transactional(readOnly = true)
  public Page selection(String context, String type, int page, int pageSize) {
    var store = require(context); validType(type); validatePage(page, pageSize, List.of(5, 10, 20, 40, 50));
    var args = parameters(store); args.put("type", type);
    Long count = named.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE tenant_id=:tenant"
        + " AND store_id=:store AND account_id=:account AND product_type=:type", args, Long.class);
    args.put("limit", pageSize); args.put("offset", ((long) page - 1) * pageSize);
    var selected = named.queryForList("SELECT id,product_id,added_at FROM store_selection_items WHERE tenant_id=:tenant"
        + " AND store_id=:store AND account_id=:account AND product_type=:type ORDER BY added_at DESC,id DESC"
        + " LIMIT :limit OFFSET :offset", args);
    var specs = specChanges.selectionSpecs(kind(type),
        selected.stream().map(entry -> number(entry.get("product_id"))).toList(), store.storeLevelId());
    List<Product> rows = new ArrayList<>();
    for (var entry : selected) {
      Long id = number(entry.get("product_id"));
      var row = sourceRow(store, type, id, false);
      if (row == null) {
        rows.add(new Product(type, number(entry.get("product_id")), "商品当前不可用", null, null, null, null, null,
            false, false, true, null, false, null, List.of("商品当前不可用，无法加入门店。"), number(entry.get("id")), time(entry.get("added_at"))));
      } else {
        var presentation = basketSpecs(row, specs.getOrDefault(id, List.of()));
        rows.add(displayProduct(row, media.publicImageUrl(number(row.get("main_image_media_id"))), presentation));
      }
    }
    return new Page(rows, count == null ? 0 : count, page, pageSize);
  }

  public Map<String, Long> counts(String context) {
    var store = require(context);
    Map<String, Long> counts = new LinkedHashMap<>(Map.of("finished", 0L, "accessory", 0L));
    jdbc.queryForList("SELECT product_type,COUNT(*) AS amount FROM store_selection_items"
        + " WHERE tenant_id=? AND store_id=? AND account_id=? GROUP BY product_type", store.tenantId(), store.storeId(), store.accountId())
        .forEach(row -> counts.put((String) row.get("product_type"), ((Number) row.get("amount")).longValue()));
    return counts;
  }

  Map<String, Object> sourceRow(CityPartnerStoreScope.Store store, String type, Long id) {
    return sourceRow(store, type, id, true);
  }

  private Map<String, Object> sourceRow(CityPartnerStoreScope.Store store, String type, Long id, boolean includeCategory) {
    var args = parameters(store); args.put("id", id);
    var rows = named.queryForList(sourceSelect(type, includeCategory) + " WHERE p.id=:id", args);
    return rows.isEmpty() ? null : rows.getFirst();
  }

  // Resolve colleagues only for the visible products without a personal entry. Historical
  // co-owners never multiply catalog rows or expose another employee's selection ID.
  private void addColleagueNames(CityPartnerStoreScope.Store store, String type, List<Map<String, Object>> rows) {
    var unowned = rows.stream().filter(row -> type.equals(row.get("product_type")) && row.get("selection_id") == null).toList();
    if (unowned.isEmpty()) { return; }
    var args = parameters(store);
    args.put("type", type);
    args.put("ids", unowned.stream().map(row -> number(row.get("id"))).toList());
    var owners = named.queryForList("""
        SELECT s.product_id, COALESCE(a.display_name,'账号已不可用') AS owner_name
        FROM store_selection_items s LEFT JOIN accounts a ON a.id=s.account_id
        WHERE s.tenant_id=:tenant AND s.store_id=:store AND s.account_id<>:account
          AND s.product_type=:type AND s.product_id IN (:ids)
        ORDER BY s.added_at,s.id
        """, args);
    Map<Long, String> names = new LinkedHashMap<>();
    for (var owner : owners) { names.putIfAbsent(number(owner.get("product_id")), (String) owner.get("owner_name")); }
    unowned.forEach(row -> row.put("selected_by_name", names.get(number(row.get("id")))));
  }

  static String operationsUnavailableState(Map<String, Object> row) {
    if (row == null) return null;
    String state = (String) row.get("source_status");
    return "warehouse".equals(state) || "recycle".equals(state) || "purged".equals(state) ? state : null;
  }

  static String unavailableReason(Map<String, Object> row) {
    if (row != null && StoreSupply.soldOut(row)) return "该商品已售完，无法加入门店。";
    String state = operationsUnavailableState(row);
    if (state == null) return "商品当前不可用，无法加入门店。";
    return switch (state) {
      case "warehouse" -> "该商品已被供应链放入仓库，无法加入门店。";
      case "recycle" -> "该商品已被供应链放入回收站，无法加入门店。";
      default -> "该商品已被供应链彻底删除，无法加入门店。";
    };
  }

  static boolean operationsSelling(Map<String, Object> row) {
    return StoreSupply.listed(row);
  }

  private static boolean visibleInCatalog(Map<String, Object> row) {
    return StoreSupply.listed(row);
  }

  private Map<String, Object> information(Map<String, Object> row) {
    String type = (String) row.get("product_type");
    Long id = number(row.get("id"));
    Object detail = "finished".equals(type) ? finished.selectionCenterDetail(id) : accessory.selectionCenterDetail(id);
    Map<String, Object> map = json.convertValue(detail, new TypeReference<LinkedHashMap<String, Object>>() {});
    List<Map<String, Object>> skus = json.convertValue(map.get("skus"), new TypeReference<List<Map<String, Object>>>() {});
    skus.forEach(sku -> sku.remove("guidePrice"));
    map.put("skus", skus);
    return map;
  }

  private Map<String, Object> catalogInformation(Map<String, Object> row, List<CatalogSpecChanges.SelectionSpec> specs,
      boolean fromBasket) {
    var keys = new LinkedHashSet<String>();
    specs.forEach(spec -> spec.variant().path("salesAttributes").fieldNames().forEachRemaining(keys::add));
    var salesKeys = List.copyOf(keys);
    long id = number(row.get("id"));
    Object detail = "finished".equals(row.get("product_type"))
        ? finished.selectionCenterMetadata(id, salesKeys, fromBasket)
        : accessory.selectionCenterMetadata(id, salesKeys, fromBasket);
    return json.convertValue(detail, new TypeReference<LinkedHashMap<String, Object>>() {});
  }

  private static CatalogSpecChanges.Kind kind(String type) {
    return "finished".equals(type) ? CatalogSpecChanges.Kind.FINISHED : CatalogSpecChanges.Kind.ACCESSORY;
  }

  @Transactional(readOnly = true)
  public Detail detail(String context, String type, Long id) {
    return detail(context, type, id, false);
  }

  @Transactional(readOnly = true)
  public Detail displayDetail(String context, String type, Long id) {
    return detail(context, type, id, true);
  }

  @Transactional(readOnly = true)
  public Detail selectionDetail(String context, Long selectionId) {
    var store = require(context);
    var items = jdbc.queryForList("""
        SELECT product_type, product_id FROM store_selection_items
        WHERE id=? AND tenant_id=? AND store_id=? AND account_id=?
        """, selectionId, store.tenantId(), store.storeId(), store.accountId());
    if (items.isEmpty()) throw new IllegalArgumentException("清单记录不存在或无权操作");
    var item = items.getFirst();
    String type = validType((String) item.get("product_type"));
    var row = sourceRow(store, type, number(item.get("product_id")));
    if (row == null) throw new OperationBlockedException("该商品已删除，无法查看详情");
    if (!selectionId.equals(number(row.get("selection_id")))) {
      throw new IllegalArgumentException("清单记录不存在或无权操作");
    }
    return catalogDetail(store, row, true);
  }

  private static List<CatalogSpecChanges.SelectionSpec> basketSpecs(Map<String, Object> row,
      List<CatalogSpecChanges.SelectionSpec> specs) {
    return operationsSelling(row) ? specs : specs.stream().filter(spec -> spec.archive() == null).toList();
  }

  private Detail detail(String context, String type, Long id, boolean catalogView) {
    var store = require(context); validType(type);
    var row = sourceRow(store, type, id);
    boolean available = catalogView ? visibleInCatalog(row) : operationsSelling(row);
    if (!available) { throw new IllegalArgumentException("商品当前不可用"); }
    addColleagueNames(store, type, List.of(row));
    if (!catalogView) {
      var info = information(row);
      var skus = json.valueToTree(info.get("skus"));
      var prices = new ArrayList<BigDecimal>();
      for (var sku : skus) {
        var price = CatalogSpecChanges.decimal(sku.path("partnerPrice"));
        if (price != null) prices.add(price);
      }
      return new Detail(project(row, (String) info.get("imageUrl"), prices, prices.isEmpty() || prices.size() < skus.size()), info);
    }

    return catalogDetail(store, row, false);
  }

  private Detail catalogDetail(CityPartnerStoreScope.Store store, Map<String, Object> row, boolean fromBasket) {
    String type = (String) row.get("product_type");
    Long id = number(row.get("id"));
    var specs = specChanges.selectionSpecs(kind(type), List.of(id), store.storeLevelId()).getOrDefault(id, List.of());
    if (fromBasket) specs = basketSpecs(row, specs);
    var info = catalogInformation(row, specs, fromBasket);
    applySpecOrder(info, specs);
    return new Detail(displayProduct(row, info, specs), info);
  }

  private void applySpecOrder(Map<String, Object> info, List<CatalogSpecChanges.SelectionSpec> specs) {
    var ordered = new ArrayList<>(specs.stream().filter(spec -> spec.archive() == null).toList());
    Map<String, DisplayDimension> dimensions = new LinkedHashMap<>();
    addDimensions(dimensions, json.valueToTree(info.get("specDimensions")));
    var names = new LinkedHashMap<>(json.convertValue(info.get("attributeNames"), new TypeReference<Map<String, String>>() {}));
    var pending = specs.stream().filter(spec -> spec.archive() != null)
        .sorted(Comparator.comparing(CatalogSpecChanges.SelectionSpec::archive, CatalogSpecChanges.REMOVAL_ORDER))
        .toList();
    for (var spec : pending) {
      var archive = spec.archive();
      long position = archive.path("skuPosition").asLong(-1);
      if (position < 0) {
        position = 0;
        while (position < ordered.size() && ordered.get((int) position).skuId() < spec.skuId()) position++;
      }
      ordered.add((int) Math.min(position, ordered.size()), spec);
      archive.path("attributeNames").fields().forEachRemaining(field -> names.putIfAbsent(field.getKey(), field.getValue().asText()));
      addDimensions(dimensions, archive.path("dimensions"));
    }
    if (ordered.stream().allMatch(spec -> "layered".equals(spec.variant().path("displayMode").asText()))) {
      ordered.sort((left, right) -> {
        for (var dimension : dimensions.values()) {
          int difference = Integer.compare(
              dimension.values().indexOf(dimensionValue(left.variant(), dimension.key())),
              dimension.values().indexOf(dimensionValue(right.variant(), dimension.key())));
          if (difference != 0) return difference;
        }
        return 0;
      });
    }
    for (var dimension : dimensions.values()) {
      var values = new HashSet<String>();
      specs.forEach(spec -> values.add(dimensionValue(spec.variant(), dimension.key())));
      dimension.values().removeIf(value -> !values.contains(value));
    }
    info.put("specDimensions", dimensions.values().stream().filter(dimension -> !dimension.values().isEmpty()).toList());
    info.put("attributeNames", names);
    info.put("skus", ordered.stream().map(StoreSelectionCatalog::displaySku).toList());
    info.put("totalStock", specs.stream().mapToLong(spec -> spec.variant().path("stock").asLong()).sum());
  }

  private static void addDimensions(Map<String, DisplayDimension> dimensions, JsonNode source) {
    for (var dimension : source) {
      String key = dimension.path("key").asText();
      if (key.isEmpty()) continue;
      var display = dimensions.computeIfAbsent(key,
          ignored -> new DisplayDimension(key, dimension.path("name").asText(key), new ArrayList<>()));
      for (var value : dimension.path("values")) {
        String text = value.asText();
        if (!display.values().contains(text)) {
          long position = dimension.path("valuePosition").asLong(display.values().size());
          display.values().add((int) Math.max(0, Math.min(position, display.values().size())), text);
        }
      }
    }
  }

  private static String dimensionValue(JsonNode variant, String key) {
    String legacyKey = switch (key) {
      case "length" -> "lengthValue";
      case "size" -> "sizeValue";
      default -> key;
    };
    return variant.path("salesAttributes").path(key).asText(variant.path(legacyKey).asText(""));
  }

  private static Map<String, Object> displaySku(CatalogSpecChanges.SelectionSpec spec) {
    var variant = spec.variant();
    var stock = variant.path("stock");
    var attributes = variant.path("salesAttributes");
    Map<String, Object> sku = new LinkedHashMap<>();
    sku.put("skuId", spec.skuId());
    sku.put("label", variant.path("variantLabel").asText(""));
    sku.put("stock", stock.isNumber() ? stock.intValue() : null);
    sku.put("allowOversell", variant.path("allowOversell").asBoolean());
    sku.put("partnerPrice", spec.partnerPrice());
    sku.put("displayMode", variant.path("displayMode").asText("single"));
    sku.put("salesAttributes", attributes.isObject() ? attributes : Map.of());
    var groups = variant.path("specGroupIds");
    if (groups.isObject() && !groups.isEmpty()) sku.put("specGroupIds", groups);
    sku.put("material", variant.path("material").asText(null));
    sku.put("lengthValue", variant.path("lengthValue").asText(null));
    sku.put("color", variant.path("color").asText(null));
    sku.put("sizeValue", variant.path("sizeValue").asText(null));
    return sku;
  }

  private Product displayProduct(Map<String, Object> row, List<CatalogSpecChanges.SelectionSpec> specs) {
    return displayProduct(row, media.publicUrl(number(row.get("main_image_media_id"))), specs);
  }

  private Product displayProduct(Map<String, Object> row, Map<String, Object> info,
      List<CatalogSpecChanges.SelectionSpec> specs) {
    return displayProduct(row, (String) info.get("imageUrl"), specs);
  }

  private Product displayProduct(Map<String, Object> row, String imageUrl, List<CatalogSpecChanges.SelectionSpec> specs) {
    var selectable = specs.stream().filter(spec -> spec.archive() == null).toList();
    boolean incomplete = selectable.isEmpty() || selectable.stream().anyMatch(spec -> spec.partnerPrice() == null);
    var prices = specs.stream().map(CatalogSpecChanges.SelectionSpec::partnerPrice).filter(price -> price != null).toList();
    return project(row, imageUrl, prices, incomplete);
  }

  private Product project(Map<String, Object> row, String imageUrl, List<BigDecimal> prices, boolean incomplete) {
    String type = (String) row.get("product_type");
    List<String> reasons = new ArrayList<>();
    boolean added = flag(row.get("added_to_store"));
    boolean sold = StoreSupply.soldOut(row);
    String unavailable = operationsUnavailableState(row);
    if (added) { reasons.add("该商品已加入门店，请勿重复添加。"); }
    if (!sold && !operationsSelling(row) && unavailable == null) { reasons.add(unavailableReason(row)); }
    if (sold) { reasons.add("该商品已售完，无法加入门店。"); }
    if (!canMaintain(type)) { reasons.add("无" + ("finished".equals(type) ? "成品现货" : "配件") + "维护权限"); }
    if (incomplete) { reasons.add("请先完善当前门店级别的商品价格配置"); }
    String colleague = (String) row.get("selected_by_name");
    return new Product(type, number(row.get("id")), (String) row.get("name"), number(row.get("category_id")),
        time(row.get("created_at")), imageUrl,
        prices.stream().min(BigDecimal::compareTo).map(BigDecimal::stripTrailingZeros).orElse(null),
        prices.stream().max(BigDecimal::compareTo).map(BigDecimal::stripTrailingZeros).orElse(null),
        sold, added, row.get("selection_id") != null || colleague != null, colleague,
        unavailable == null && reasons.isEmpty() && colleague == null, unavailable, reasons, number(row.get("selection_id")), time(row.get("added_at")));
  }

  public static Long number(Object value) { return value == null ? null : ((Number) value).longValue(); }
  private static LocalDateTime time(Object value) { return value instanceof java.sql.Timestamp t ? t.toLocalDateTime() : (LocalDateTime) value; }
  private static boolean flag(Object value) { return Boolean.TRUE.equals(value) || value instanceof Number n && n.intValue() != 0; }
  private static void validatePage(int page, int size, List<Integer> sizes) {
    if (page < 1 || !sizes.contains(size)) { throw new IllegalArgumentException("分页参数无效"); }
  }
}

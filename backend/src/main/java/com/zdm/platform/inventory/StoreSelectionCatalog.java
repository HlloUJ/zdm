package com.zdm.platform.inventory;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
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
      boolean inSelection, String selectedByName, boolean canAdd, List<String> reasons, Long selectionId, LocalDateTime addedAt) {
    public Product { reasons = List.copyOf(reasons); }
  }
  public record Page(List<Product> records, long total, int page, int pageSize) {
    public Page { records = List.copyOf(records); }
  }
  public record Context(String key, String storeName, Map<String, Boolean> maintain) {
    public Context { maintain = Map.copyOf(maintain); }
  }
  public record Detail(Product product, Map<String, Object> information) {
    public Detail { information = java.util.Collections.unmodifiableMap(new LinkedHashMap<>(information)); }
  }
  private record DisplayDimension(String key, String name, List<String> values) {}
  private record ArchivedSpec(CatalogSpecChanges.Task task, List<String> values, int leaf) {
    String leafValue() { return values.get(leaf); }
    JsonNode snapshot() { return task.snapshot(); }
  }

  private final JdbcTemplate jdbc;
  private final NamedParameterJdbcTemplate named;
  private final CityPartnerStoreScope scopes;
  private final PermissionGuard guard;
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessory;
  private final CatalogSpecChanges specChanges;
  private final ObjectMapper json;

  public StoreSelectionCatalog(JdbcTemplate jdbc, CityPartnerStoreScope scopes, PermissionGuard guard,
      StoreFinishedProductService finished, StoreAccessoryProductService accessory,
      CatalogSpecChanges specChanges, ObjectMapper json) {
    this.jdbc = jdbc;
    this.named = new NamedParameterJdbcTemplate(jdbc);
    this.scopes = scopes;
    this.guard = guard;
    this.finished = finished;
    this.accessory = accessory;
    this.specChanges = specChanges;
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
  private String sourceSelect(String type) {
    validType(type);
    return "SELECT '" + type + "' AS product_type,p.id,p.name,p.category_id,p.created_at,p.total_stock,p.source_status,"
        + "p.status,p.operations_deleted,p.operations_invalidated_at,"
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
    // Match the operations tab's effective state, which treats zero stock as sold out.
    String sql = "SELECT * FROM (" + sourceSelect("finished") + " UNION ALL " + sourceSelect("accessory")
        + ") catalog WHERE status='selling' AND operations_deleted=FALSE AND total_stock<>0";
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
    if (categoryId != null) {
      validType(categoryType);
      List<Category> tree = categories(context).stream().filter(c -> c.type().equals(categoryType)).toList();
      if (tree.stream().noneMatch(c -> c.id().equals(categoryId))) { throw new IllegalArgumentException("商品分类无效"); }
      Set<Long> ids = new HashSet<>(Set.of(categoryId));
      boolean changed;
      do { changed = false; for (var c : tree) { if (ids.contains(c.parentId())) { changed |= ids.add(c.id()); } } } while (changed);
      sql += " AND product_type=:categoryType AND category_id IN (:categoryIds)";
      args.put("categoryType", categoryType); args.put("categoryIds", ids);
    }
    Long total = named.queryForObject("SELECT COUNT(*) FROM (" + sql + ") counted", args, Long.class);
    args.put("limit", pageSize); args.put("offset", ((long) page - 1) * pageSize);
    var rows = named.queryForList(sql + " ORDER BY created_at DESC,product_type ASC,id DESC LIMIT :limit OFFSET :offset", args);
    addColleagueNames(store, "finished", rows);
    addColleagueNames(store, "accessory", rows);
    Map<String, Map<Long, List<CatalogSpecChanges.OperationsSpec>>> retained = new LinkedHashMap<>();
    for (var kind : CatalogSpecChanges.Kind.values()) {
      var ids = rows.stream().filter(row -> kind.key.equals(row.get("product_type")))
          .map(row -> number(row.get("id"))).toList();
      retained.put(kind.key, specChanges.retainedOperationsSpecs(kind, ids));
    }
    return new Page(rows.stream().map(row -> displayProduct(row, store.storeLevelId(),
            retained.get(row.get("product_type")).getOrDefault(number(row.get("id")), List.of()))).toList(),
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
    var retained = specChanges.retainedOperationsSpecs(kind(type),
        selected.stream().map(entry -> number(entry.get("product_id"))).toList());
    List<Product> rows = new ArrayList<>();
    for (var entry : selected) {
      Long id = number(entry.get("product_id"));
      var row = sourceRow(store, type, id);
      if (row == null) {
        rows.add(new Product(type, number(entry.get("product_id")), "商品当前不可用", null, null, null, null, null,
            false, false, true, null, false, List.of("商品当前不可用，无法加入门店。"), number(entry.get("id")), time(entry.get("added_at"))));
      } else if (selectableSource(row)) {
        rows.add(displayProduct(row, store.storeLevelId(), retained.getOrDefault(id, List.of())));
      } else {
        rows.add(project(row, Map.of(), List.of(), store.storeLevelId()));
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
    var args = parameters(store); args.put("id", id);
    var rows = named.queryForList(sourceSelect(type) + " WHERE p.id=:id", args);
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

  private static boolean operationsSelling(Map<String, Object> row) {
    return row != null && "selling".equals(row.get("status")) && !flag(row.get("operations_deleted"));
  }

  static boolean selectableSource(Map<String, Object> row) {
    return operationsSelling(row) && List.of("selling", "soldOut").contains(row.get("source_status"));
  }

  private static boolean visibleInCatalog(Map<String, Object> row) {
    return operationsSelling(row) && number(row.get("total_stock")) != 0;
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

  private Detail detail(String context, String type, Long id, boolean catalogView) {
    var store = require(context); validType(type);
    var row = sourceRow(store, type, id);
    boolean available = catalogView ? visibleInCatalog(row) : selectableSource(row);
    if (!available) { throw new IllegalArgumentException("商品当前不可用"); }
    addColleagueNames(store, type, List.of(row));
    Map<String, Object> info = information(row);
    Long level = store.storeLevelId();
    if (!catalogView) return new Detail(project(row, info, List.of(), level), info);

    var kind = kind(type);
    var retained = withoutLiveSkus(info,
        specChanges.retainedOperationsSpecs(kind, List.of(id)).getOrDefault(id, List.of()));
    var product = project(row, info, retained, level);
    var removed = removedSpecs(kind, id, level, info);
    if (!removed.isEmpty()) info.put("removedSpecs", removed);
    includeRetainedSpecs(info, retained, level);
    long stock = 0;
    for (JsonNode sku : json.valueToTree(info.get("skus"))) stock += sku.path("stock").asLong();
    info.put("totalStock", stock);
    return new Detail(product, info);
  }

  private List<CatalogSpecChanges.OperationsSpec> withoutLiveSkus(Map<String, Object> info,
      List<CatalogSpecChanges.OperationsSpec> retained) {
    if (retained.isEmpty()) return retained;
    Set<Long> liveIds = new HashSet<>();
    json.valueToTree(info.get("skus")).forEach(sku -> liveIds.add(sku.path("skuId").asLong()));
    return retained.stream().filter(task -> !liveIds.contains(task.skuId())).toList();
  }

  private void includeRetainedSpecs(Map<String, Object> info, List<CatalogSpecChanges.OperationsSpec> retained, Long storeLevel) {
    if (retained.isEmpty()) return;
    var skus = new ArrayList<>(json.convertValue(info.get("skus"), new TypeReference<List<Map<String, Object>>>() {}));
    var names = new LinkedHashMap<>(json.convertValue(info.get("attributeNames"), new TypeReference<Map<String, String>>() {}));
    Map<String, DisplayDimension> dimensions = new LinkedHashMap<>();
    addDimensions(dimensions, json.valueToTree(info.get("specDimensions")));
    // Undo deletions newest first. Within each save, insert rows in their original order.
    var ordered = retained.stream()
        .sorted(Comparator.comparing(CatalogSpecChanges.OperationsSpec::snapshot, CatalogSpecChanges.REMOVAL_ORDER))
        .toList();
    for (var spec : ordered) {
      var archive = spec.snapshot();
      long savedPosition = archive.path("skuPosition").asLong(-1);
      int position = 0;
      if (savedPosition >= 0) {
        position = (int) Math.min(savedPosition, skus.size());
      } else {
        while (position < skus.size() && number(skus.get(position).get("skuId")) < spec.skuId()) position++;
      }
      skus.add(position, archivedSku(spec.skuId(), archive, storeLevel));
      archive.path("attributeNames").fields().forEachRemaining(field -> names.putIfAbsent(field.getKey(), field.getValue().asText()));
      addDimensions(dimensions, archive.path("dimensions"));
    }
    info.put("skus", skus);
    info.put("attributeNames", names);
    info.put("specDimensions", List.copyOf(dimensions.values()));
  }

  private static void addDimensions(Map<String, DisplayDimension> dimensions, JsonNode source) {
    for (var dimension : source) {
      String key = dimension.path("key").asText();
      if (key.isEmpty()) continue;
      var display = dimensions.computeIfAbsent(key,
          ignored -> new DisplayDimension(key, dimension.path("name").asText(key), new ArrayList<>()));
      long position = dimension.path("valuePosition").asLong(display.values().size());
      for (var value : dimension.path("values")) {
        String text = value.asText();
        if (!display.values().contains(text)) {
          display.values().add((int) Math.min(position, display.values().size()), text);
        }
      }
    }
  }

  private List<Map<String, Object>> removedSpecs(CatalogSpecChanges.Kind kind, long product, Long storeLevel,
      Map<String, Object> information) {
    JsonNode dimensions = json.valueToTree(information.get("specDimensions"));
    JsonNode active = json.valueToTree(information.get("skus"));
    if (dimensions.isEmpty() || active.isEmpty()) return List.of();

    var keys = new ArrayList<String>();
    dimensions.forEach(dimension -> keys.add(dimension.path("key").asText()));
    var activePaths = new HashSet<List<String>>();
    var activePeers = new LinkedHashMap<Long, List<String>>();
    for (JsonNode sku : active) {
      if (!"layered".equals(sku.path("displayMode").asText())) return List.of();
      var values = dimensionValues(sku, keys);
      activePaths.add(values);
      activePeers.put(sku.path("skuId").asLong(), values);
    }

    var archives = new LinkedHashMap<Long, ArchivedSpec>();
    for (var task : specChanges.editorTasks(kind, product, CatalogSpecChanges.OPERATIONS)) {
      if (!"removed".equals(task.state()) || !task.handled() || task.snapshot() == null) continue;
      var archive = task.snapshot();
      var variant = archive.path("variant");
      if (!variant.isObject() || !"layered".equals(variant.path("displayMode").asText())) continue;
      var values = dimensionValues(variant, keys);
      var archivedDimensions = archive.path("dimensions");
      int leaf = keys.indexOf(archivedDimensions.path(archivedDimensions.size() - 1).path("key").asText());
      if (leaf < 0) leaf = keys.size() - 1;
      if (!values.get(leaf).isEmpty()) archives.put(task.skuId(), new ArchivedSpec(task, values, leaf));
    }

    var result = new ArrayList<Map<String, Object>>();
    for (var row : archives.values()) {
      if (activePaths.contains(row.values()) || !hasActivePeer(row, activePeers, archives)) continue;
      var task = row.task();
      var sku = archivedSku(task.skuId(), row.snapshot(), storeLevel);
      sku.put("supplierRemoved", task.supplierRemoved());
      sku.put("operationsRemoved", task.handled());
      result.add(sku);
    }
    return result;
  }

  private Map<String, Object> archivedSku(long skuId, JsonNode archive, Long storeLevel) {
    var variant = archive.path("variant");
    var attributes = variant.path("salesAttributes");
    var stock = variant.path("stock");
    Map<String, Object> sku = new LinkedHashMap<>();
    sku.put("skuId", skuId);
    sku.put("label", variant.path("variantLabel").asText(""));
    sku.put("stock", stock.isNumber() ? stock.intValue() : null);
    sku.put("partnerPrice", archivedPartnerPrice(archive, storeLevel));
    sku.put("displayMode", variant.path("displayMode").asText("single"));
    sku.put("salesAttributes", attributes.isObject()
        ? json.convertValue(attributes, new TypeReference<Map<String, String>>() {}) : Map.of());
    sku.put("material", variant.path("material").asText(null));
    sku.put("lengthValue", variant.path("lengthValue").asText(null));
    sku.put("color", variant.path("color").asText(null));
    sku.put("sizeValue", variant.path("sizeValue").asText(null));
    return sku;
  }

  private static boolean hasActivePeer(ArchivedSpec row, Map<Long, List<String>> active, Map<Long, ArchivedSpec> archives) {
    var peers = new ArrayList<Long>();
    row.snapshot().path("peerSkuIds").forEach(peer -> peers.add(peer.asLong()));
    var visited = new HashSet<Long>();
    for (int index = 0; index < peers.size(); index++) {
      long sku = peers.get(index);
      if (!visited.add(sku)) continue;
      var remaining = active.get(sku);
      if (remaining != null && row.leafValue().equals(remaining.get(row.leaf()))) return true;
      var archived = archives.get(sku);
      if (archived != null && row.leaf() == archived.leaf() && row.leafValue().equals(archived.leafValue())) {
        archived.snapshot().path("peerSkuIds").forEach(peer -> peers.add(peer.asLong()));
      }
    }
    return false;
  }

  private static List<String> dimensionValues(JsonNode sku, List<String> keys) {
    return keys.stream().map(key -> {
      String legacyKey = switch (key) {
        case "length" -> "lengthValue";
        case "size" -> "sizeValue";
        default -> key;
      };
      return sku.path("salesAttributes").path(key).asText(sku.path(legacyKey).asText("")).trim();
    }).toList();
  }

  private static BigDecimal archivedPartnerPrice(JsonNode archive, Long storeLevel) {
    if (storeLevel != null) {
      for (JsonNode price : archive.path("tiers")) {
        if (price.path("storeLevelId").asLong() == storeLevel) return CatalogSpecChanges.decimal(price.path("price"));
      }
    }
    return null;
  }

  private Product displayProduct(Map<String, Object> row, Long storeLevel, List<CatalogSpecChanges.OperationsSpec> retained) {
    var info = information(row);
    return project(row, info, withoutLiveSkus(info, retained), storeLevel);
  }

  private Product project(Map<String, Object> row, Map<String, Object> info,
      List<CatalogSpecChanges.OperationsSpec> retained, Long storeLevel) {
    String type = (String) row.get("product_type");
    List<String> reasons = new ArrayList<>();
    boolean added = flag(row.get("added_to_store"));
    boolean sold = "soldOut".equals(row.get("source_status")) || number(row.get("total_stock")) <= 0;
    if (added) { reasons.add("该商品已加入门店，请勿重复添加。"); }
    if (!selectableSource(row)) { reasons.add("商品已下架，无法加入门店。"); }
    if (sold) { reasons.add("该商品已售完，无法加入门店。"); }
    if (!canMaintain(type)) { reasons.add("无" + ("finished".equals(type) ? "成品现货" : "配件") + "维护权限"); }
    List<BigDecimal> prices = new ArrayList<>();
    boolean incomplete = false;
    Object value = info.get("skus");
    if (value instanceof List<?> skus) {
      incomplete = skus.isEmpty();
      for (Object item : skus) {
        Object amount = ((Map<?, ?>) item).get("partnerPrice");
        if (amount == null) { incomplete = true; } else { prices.add(new BigDecimal(amount.toString())); }
      }
      if (incomplete) { reasons.add("请先完善当前门店级别的商品价格配置"); }
    }
    retained.stream().map(task -> archivedPartnerPrice(task.snapshot(), storeLevel)).filter(Objects::nonNull)
        .forEach(prices::add);
    String colleague = (String) row.get("selected_by_name");
    return new Product(type, number(row.get("id")), (String) row.get("name"), number(row.get("category_id")),
        time(row.get("created_at")), (String) info.get("imageUrl"),
        prices.stream().min(BigDecimal::compareTo).orElse(null), prices.stream().max(BigDecimal::compareTo).orElse(null),
        sold, added, row.get("selection_id") != null || colleague != null, colleague,
        reasons.isEmpty() && colleague == null, reasons, number(row.get("selection_id")), time(row.get("added_at")));
  }

  public static Long number(Object value) { return value == null ? null : ((Number) value).longValue(); }
  private static LocalDateTime time(Object value) { return value instanceof java.sql.Timestamp t ? t.toLocalDateTime() : (LocalDateTime) value; }
  private static boolean flag(Object value) { return Boolean.TRUE.equals(value) || value instanceof Number n && n.intValue() != 0; }
  private static void validatePage(int page, int size, List<Integer> sizes) {
    if (page < 1 || !sizes.contains(size)) { throw new IllegalArgumentException("分页参数无效"); }
  }
}

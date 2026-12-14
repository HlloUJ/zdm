package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.inventory.CatalogSpecChanges.Kind;
import com.zdm.platform.inventory.CityPartnerStoreScope.Store;
import com.zdm.platform.inventory.StorePriceRuleService.PriceChange;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/** Captures effective prices while the caller holds the store category and price rule locks. */
@Service
class StoreCategoryPriceLog {
  static final String SUMMARY = "从价格配置模块修改分类价格系数";
  record Batch(Kind kind, List<Map<String, Object>> listings, Map<Long, Map<String, Object>> before) {}

  private final NamedParameterJdbcTemplate jdbc;
  private final ObjectMapper json;
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessories;

  StoreCategoryPriceLog(NamedParameterJdbcTemplate jdbc, ObjectMapper json,
      StoreFinishedProductService finished, StoreAccessoryProductService accessories) {
    this.jdbc = jdbc;
    this.json = json;
    this.finished = finished;
    this.accessories = accessories;
  }

  Batch capture(Store store, String scope, List<PriceChange> writes) {
    Kind kind = "finished".equals(scope) ? Kind.FINISHED : Kind.ACCESSORY;
    if (writes.isEmpty()) return new Batch(kind, List.of(), Map.of());
    var coefficients = writes.stream().collect(Collectors.toMap(PriceChange::categoryId, PriceChange::coefficient));
    var parameters = Map.of("store", store.storeId(), "tenant", store.tenantId(), "scope", scope,
        "categories", coefficients.keySet());
    // An unchanged rule must not produce a log even when a stored fallback price is stale.
    var listings = jdbc.queryForList("""
        SELECT l.*, p.name AS log_name, r.coefficient AS old_coefficient
        FROM %s l JOIN %s p ON p.id=l.%s
        LEFT JOIN store_price_rules r ON r.tenant_id=l.tenant_id AND r.store_id=l.store_id
          AND r.category_id=l.store_category_id AND r.kind='price' AND r.scope=:scope
        WHERE l.tenant_id=:tenant AND l.store_id=:store AND l.store_category_id IN (:categories)
        ORDER BY l.%s FOR UPDATE OF l
        """.formatted(kind.listings(), kind.products(), kind.productKey(), kind.productKey()), parameters);
    listings.removeIf(row -> row.get("old_coefficient") instanceof BigDecimal old
        && old.compareTo(coefficients.get(((Number) row.get("store_category_id")).longValue())) == 0);
    return new Batch(kind, listings, snapshots(store, kind, listings));
  }

  void record(Store store, Batch batch) {
    if (batch.listings().isEmpty()) return;
    var updated = snapshots(store, batch.kind(), batch.listings());
    for (var listing : batch.listings()) {
      Long id = ((Number) listing.get(batch.kind().productKey())).longValue();
      var before = batch.before().get(id);
      var after = updated.get(id);
      if (!salePriceChanged(before, after)) continue;
      String name = (String) listing.get("log_name");
      String status = (String) listing.get("status");
      if (batch.kind() == Kind.FINISHED) finished.logCategoryPrice(store, id, name, status, before, after);
      else accessories.logCategoryPrice(store, id, name, status, before, after);
    }
  }

  private Map<Long, Map<String, Object>> snapshots(Store store, Kind kind, List<Map<String, Object>> listings) {
    if (listings.isEmpty()) return Map.of();
    return kind == Kind.FINISHED ? finished.categoryPriceSnapshots(store, listings)
        : accessories.categoryPriceSnapshots(store, listings);
  }

  private boolean salePriceChanged(Map<String, Object> before, Map<String, Object> after) {
    Map<Long, BigDecimal> old = new HashMap<>();
    for (JsonNode row : json.valueToTree(before.get("销售规格"))) {
      old.put(row.path("skuId").asLong(), CatalogSpecChanges.decimal(row.path("salePrice")));
    }
    for (JsonNode row : json.valueToTree(after.get("销售规格"))) {
      if (!"auto".equals(row.path("priceMode").asText())) continue;
      var amount = CatalogSpecChanges.decimal(row.path("salePrice"));
      var previous = old.get(row.path("skuId").asLong());
      if (amount != null && (previous == null || previous.compareTo(amount) != 0)) return true;
    }
    return false;
  }
}

package com.zdm.platform.inventory;

import com.zdm.platform.inventory.CatalogSpecChanges.Kind;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** One operations log per product and level. The existing log services select changed SKUs. */
@Service
class VariantPriceTierLogs {
  private final JdbcTemplate jdbc;
  private final FinishedOperationLogService finished;
  private final AccessoryOperationLogService accessory;

  VariantPriceTierLogs(JdbcTemplate jdbc, FinishedOperationLogService finished, AccessoryOperationLogService accessory) {
    this.jdbc = jdbc;
    this.finished = finished;
    this.accessory = accessory;
  }

  private record Product(long id, String name, String sku, String publisher, Long creator, String status) {}

  private static final class Snapshot {
    final List<Map<String, Object>> variants = new ArrayList<>();
    final List<Map<String, Object>> prices = new ArrayList<>();

    Map<String, Object> fields(String status, List<Map<String, Object>> tiers) {
      return Map.of("状态", status, "销售规格", variants, "层级价格", tiers);
    }
  }

  private Map<Product, Snapshot> snapshots(Kind kind, Long level, String name) {
    Map<Product, Snapshot> result = new LinkedHashMap<>();
    jdbc.query("""
        SELECT p.id, p.name, p.sku, p.publisher_type, p.created_by_account_id, p.status,
               v.id AS sku_id, v.variant_label, v.cost_price, v.stock,
               t.price_coefficient, t.price, COALESCE(t.price_source, 'auto') AS price_source
        FROM %1$s_products p
        JOIN %1$s_product_variants v ON v.%1$s_product_id=p.id AND v.spec_deleted=FALSE
        LEFT JOIN %1$s_product_prices t ON t.%1$s_product_id=p.id AND t.sku_id=v.id AND t.store_level_id=?
        WHERE p.operations_deleted=FALSE
        ORDER BY p.id, v.sku_order, v.id FOR UPDATE
        """.formatted(kind.key), rs -> {
          var product = new Product(rs.getLong("id"), rs.getString("name"), rs.getString("sku"),
              rs.getString("publisher_type"), rs.getObject("created_by_account_id", Long.class), rs.getString("status"));
          var snapshot = result.computeIfAbsent(product, ignored -> new Snapshot());
          var variant = new LinkedHashMap<String, Object>();
          variant.put("skuId", rs.getLong("sku_id"));
          variant.put("variantLabel", rs.getString("variant_label"));
          variant.put("costPrice", rs.getBigDecimal("cost_price"));
          variant.put("stock", rs.getObject("stock"));
          snapshot.variants.add(variant);
          var tier = new LinkedHashMap<String, Object>();
          tier.put("skuId", variant.get("skuId"));
          tier.put("variantLabel", variant.get("variantLabel"));
          tier.put("storeLevelId", level);
          tier.put("storeLevelName", name);
          tier.put("priceCoefficient", rs.getBigDecimal("price_coefficient"));
          tier.put("price", rs.getBigDecimal("price"));
          tier.put("priceSource", rs.getString("price_source"));
          snapshot.prices.add(tier);
        }, level);
    return result;
  }

  void visibilityChanged(Kind kind, Long level, String name, boolean added) {
    snapshots(kind, level, name).forEach((product, snapshot) ->
        record(kind, product, snapshot, added ? List.of() : snapshot.prices, added ? snapshot.prices : List.of()));
  }

  void sync(Kind kind, Long level, String name, Runnable write) {
    var before = snapshots(kind, level, name);
    write.run();
    snapshots(kind, level, name).forEach((product, snapshot) -> {
      var old = before.get(product);
      if (old != null && !old.prices.equals(snapshot.prices)) {
        record(kind, product, snapshot, old.prices, snapshot.prices);
      }
    });
  }

  private void record(Kind kind, Product product, Snapshot snapshot,
      List<Map<String, Object>> previous, List<Map<String, Object>> current) {
    var before = snapshot.fields(product.status(), previous);
    var after = snapshot.fields(product.status(), current);
    if (kind == Kind.FINISHED) {
      var item = new FinishedProduct();
      item.setId(product.id());
      item.setName(product.name());
      item.setSku(product.sku());
      item.setPublisherType(product.publisher());
      item.setCreatedByAccountId(product.creator());
      finished.recordOperation(item, before, after, "PRICE_UPDATE");
    } else {
      var item = new AccessoryProduct();
      item.setId(product.id());
      item.setName(product.name());
      item.setSku(product.sku());
      item.setPublisherType(product.publisher());
      item.setCreatedByAccountId(product.creator());
      accessory.recordOperation(item, before, after, "PRICE_UPDATE");
    }
  }
}

package com.zdm.platform.inventory;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** Supply-side eligibility is separate from the physical count and from the staff decision to relist. */
final class SupplyAvailability {
  private SupplyAvailability() {}

  record Change(String destination, boolean purge) {}
  record Current(String source, boolean available) {}

  // SELECT * returns the original quantities for unopened catalog rows as well.
  // Narrow projections already return the effective number, under the same alias.
  static Object total(Map<String,Object> row) {
    if (row.containsKey("inventory_opened") && !ProductUpstreamState.flag(row.get("inventory_opened"))) return 0;
    return row.get("total_stock");
  }

  static Current current(JdbcTemplate jdbc, String table, long id, Map<String,Object> row) {
    boolean available = total(row) instanceof Number n && n.intValue() > 0
        || allowsOversell(jdbc, table, id);
    return new Current(state(row, available), available);
  }

  // Filter the operations list by the effective selling state before loading prices and media.
  static String listedCondition(String kind) {
    if (!"finished".equals(kind) && !"accessory".equals(kind)) {
      throw new IllegalArgumentException("商品类型不正确");
    }
    return "source_status = 'selling' AND supply_sold_out = FALSE AND ((inventory_opened AND total_stock > 0) OR EXISTS ("
        + "SELECT 1 FROM " + kind + "_product_variants v WHERE v." + kind + "_product_id = "
        + kind + "_products.id AND v.spec_deleted = FALSE AND v.allow_oversell = TRUE))";
  }

  static boolean allowsOversell(List<? extends CatalogSpecVariant> variants) {
    return variants.stream().anyMatch(v -> Boolean.TRUE.equals(v.getAllowOversell()));
  }

  static boolean allowsOversell(JdbcTemplate jdbc, String table, long id) {
    String query = switch (table) {
      case "finished_products" -> "SELECT EXISTS(SELECT 1 FROM finished_product_variants WHERE finished_product_id=? AND spec_deleted=FALSE AND allow_oversell=TRUE)";
      case "accessory_products" -> "SELECT EXISTS(SELECT 1 FROM accessory_product_variants WHERE accessory_product_id=? AND spec_deleted=FALSE AND allow_oversell=TRUE)";
      default -> throw new IllegalArgumentException("商品模块不正确");
    };
    return Boolean.TRUE.equals(jdbc.queryForObject(query, Boolean.class, id));
  }

  static String state(String source, boolean held, boolean available) {
    if ("recycle".equals(source) || "purged".equals(source)) { return source; }
    return held || !available ? "soldOut" : source;
  }

  static String state(Map<String,Object> row, boolean available) {
    return state((String) row.get("source_status"), ProductUpstreamState.flag(row.get("supply_sold_out")), available);
  }

  static void normalize(List<? extends CatalogSpecVariant> variants, List<? extends CatalogSpecVariant> previous) {
    if (variants == null) { return; }
    var saved = new HashMap<Long, CatalogSpecVariant>();
    previous.forEach(v -> saved.put(v.getId(), v));
    for (var variant : variants) {
      var before = saved.get(variant.getId());
      if (variant.getAllowOversell() == null) {
        variant.setAllowOversell(before != null && Boolean.TRUE.equals(before.getAllowOversell()));
      }
      // Catalog submissions never own physical quantities, including from older clients.
      variant.setStock(before == null ? 0 : before.getStock());
    }
  }
}

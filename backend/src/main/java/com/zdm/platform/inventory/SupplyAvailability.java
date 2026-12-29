package com.zdm.platform.inventory;

import com.zdm.platform.common.FieldValidationException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** Supply-side eligibility is separate from the physical count and from the staff decision to relist. */
final class SupplyAvailability {
  private SupplyAvailability() {}

  record Change(String destination, boolean purge) {}
  record Current(String source, boolean available) {}

  static Current current(JdbcTemplate jdbc, String table, long id, Map<String,Object> row) {
    boolean available = row.get("total_stock") instanceof Number n && n.intValue() > 0
        || allowsOversell(jdbc, table, id);
    return new Current(state(row, available), available);
  }

  // Filter the operations list by the effective selling state before loading prices and media.
  static String listedCondition(String kind) {
    if (!"finished".equals(kind) && !"accessory".equals(kind)) {
      throw new IllegalArgumentException("商品类型不正确");
    }
    return "source_status = 'selling' AND supply_sold_out = FALSE AND (total_stock > 0 OR EXISTS ("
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
    long total = 0;
    for (var variant : variants) {
      var before = saved.get(variant.getId());
      if (variant.getAllowOversell() == null) {
        variant.setAllowOversell(before != null && Boolean.TRUE.equals(before.getAllowOversell()));
      }
      Integer stock = variant.getStock();
      if (stock == null || stock < 0) {
        throw new FieldValidationException("variants", "数量必须为非负整数");
      }
      // Persisted zero is valid when editing a sold-out SKU, including turning its switch off.
      if (stock == 0 && !variant.getAllowOversell() && (before == null || !Integer.valueOf(0).equals(before.getStock()))) {
        throw new FieldValidationException("variants", "不允许超卖的规格，数量必须大于 0");
      }
      total += stock;
      if (total > Integer.MAX_VALUE) { throw new FieldValidationException("variants", "总库存超出允许范围"); }
    }
  }
}

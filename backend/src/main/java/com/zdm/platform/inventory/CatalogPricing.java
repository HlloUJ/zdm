package com.zdm.platform.inventory;

import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

/** One readiness rule for lists, pricing and all publication paths. A zero price is a price. */
final class CatalogPricing {
  private CatalogPricing() {}

  static void checkCost(ManagedCatalogProduct request, Long key, BigDecimal saved, BigDecimal cost, String field) {
    if (cost == null || cost.signum() < 0 || cost.stripTrailingZeros().scale() > 2) {
      throw new FieldValidationException(field, "请输入大于或等于0且最多两位小数的成本价");
    }
    // Old price payloads only carry a cost snapshot. Never mistake it for an intentional change.
    var expected = request.getExpectedCosts();
    BigDecimal original = expected != null && expected.containsKey(key) ? expected.get(key) : cost;
    if (saved == null ? original != null : original == null || saved.compareTo(original) != 0) {
      throw new OperationBlockedException("成本价已变化，请刷新后重试");
    }
  }

  static void requireGuideRate(BigDecimal rate, BigDecimal saved) {
    if (rate.stripTrailingZeros().scale() > 2 && (saved == null || saved.compareTo(rate) != 0)) {
      throw new FieldValidationException("priceCoefficient", "价格系数最多保留两位小数");
    }
  }

  // Manual entry can start at either end. The other field must be its two-decimal conversion.
  // Unchanged historical rates can be more precise, and automatic prices always use the configured rate.
  static boolean matchesPrice(BigDecimal cost, BigDecimal rate, BigDecimal amount, String source,
      BigDecimal savedRate, BigDecimal savedAmount) {
    boolean manual = "manual".equals(source);
    if (manual && rate.stripTrailingZeros().scale() > 2 &&
        (savedRate == null || savedAmount == null || savedRate.compareTo(rate) != 0 || savedAmount.compareTo(amount) != 0)) {
      return false;
    }
    if (cost.multiply(rate).setScale(2, RoundingMode.HALF_UP).compareTo(amount) == 0) return true;
    return manual && cost.signum() > 0 && amount.stripTrailingZeros().scale() <= 2
        && amount.divide(cost, 2, RoundingMode.HALF_UP).compareTo(rate) == 0;
  }

  record Progress(Set<Long> priced, int total) {
    boolean complete() { return total > 0 && total == priced.size(); }
  }

  static Map<Long, Progress> progress(JdbcTemplate jdbc, String kind, Collection<Long> ids) {
    if (ids.isEmpty()) return Map.of();
    String query = readinessQuery(kind, false);
    var result = new HashMap<Long, Progress>();
    new NamedParameterJdbcTemplate(jdbc).query(query, Map.of("ids", ids), row -> {
      long id = row.getLong("product_id");
      var previous = result.computeIfAbsent(id, ignored -> new Progress(new HashSet<>(), 0));
      if (row.getBoolean("ready")) previous.priced().add(row.getLong("item_id"));
      result.put(id, new Progress(previous.priced(), previous.total() + 1));
    });
    return result;
  }

  static String visiblePricingIds(String kind, boolean priced) {
    // Apply the same progress calculation as the corresponding limited pricing tab.
    String products = "slab".equals(kind) ? "slab_inventory" : kind + "_products";
    String stock = "slab".equals(kind) ? "catalog.stock" : "IF(catalog.inventory_opened,catalog.total_stock,0)";
    return "SELECT status_rows.product_id FROM (" + readinessQuery(kind, false, false) + ") status_rows"
        + " JOIN " + products + " catalog ON catalog.id=status_rows.product_id"
        + " WHERE catalog.source_status IN ('selling','warehouse') AND COALESCE(" + stock + ",1)<>0"
        + " GROUP BY status_rows.product_id HAVING MIN(COALESCE(status_rows.ready,0))=" + (priced ? "1" : "0");
  }

  private static String readinessQuery(String kind, boolean explain) {
    return readinessQuery(kind, explain, true);
  }

  private static String readinessQuery(String kind, boolean explain, boolean byId) {
    if (!List.of("finished", "accessory", "slab").contains(kind)) throw new IllegalArgumentException("商品类型不正确");
    boolean slab = kind.equals("slab");
    String product = slab ? "v.id" : "v." + kind + "_product_id";
    String match = slab ? "p.slab_id=v.id" : "p." + kind + "_product_id=" + product + " AND p.sku_id=v.id";
    String guide = slab ? "v.guide_price>=0 AND v.guide_price_coefficient>=0"
        : "EXISTS (SELECT 1 FROM " + kind + "_product_guide_prices g WHERE g." + kind
          + "_product_id=" + product + " AND g.sku_id=v.id AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price)";
    String missingLevels = """
        FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM %s p WHERE %s AND p.store_level_id=l.id
            AND p.price>=0 AND p.price_coefficient>=0 AND p.cost_price=v.cost_price
        )
        """.formatted(slab ? "slab_prices" : kind + "_product_prices", match);
    String variants = " FROM " + (slab ? "slab_inventory" : kind + "_product_variants") + " v WHERE "
        + (byId ? product + " IN (:ids)" : "1=1") + (slab ? "" : " AND v.spec_deleted=FALSE");
    if (!explain) {
      return "SELECT " + product + " AS product_id,v.id AS item_id,(v.cost_price>=0 AND " + guide
          + " AND EXISTS(SELECT 1 FROM store_levels) AND NOT EXISTS(SELECT 1 " + missingLevels
          + ")) AS ready" + variants;
    }
    // The blocked action identifies missing fields but never reveals price amounts.
    return """
        SELECT %s AS item, CONCAT_WS('、',
          IF(v.cost_price>=0, NULL, '成本价'),
          IF(%s, NULL, '指导价'),
          IF(EXISTS(SELECT 1 FROM store_levels), NULL, '门店级别'),
          (SELECT GROUP_CONCAT(CONCAT(l.name,'合作价') ORDER BY l.id SEPARATOR '、') %s)) AS missing
        %s HAVING missing<>'' ORDER BY v.id LIMIT 3
        """.formatted(slab ? "v.name" : "CONCAT(COALESCE(v.variant_label,''),'（规格 ID ',v.id,'）')",
            guide, missingLevels, variants);
  }

  static void requireReady(JdbcTemplate jdbc, String kind, long id) {
    var status = progress(jdbc, kind, List.of(id)).get(id);
    if (status == null || !status.complete()) {
      var missing = new NamedParameterJdbcTemplate(jdbc).query(readinessQuery(kind, true), Map.of("ids", List.of(id)),
          (row, index) -> row.getString("item") + "需完善" + row.getString("missing"));
      String detail = missing.isEmpty() ? "请检查有效规格和门店级别" : String.join("，", missing);
      throw new OperationBlockedException("商品定价未完成，" + detail
          + "。请先完善价格后再上架。");
    }
  }

  static void attach(JdbcTemplate jdbc, String kind, List<? extends ManagedCatalogProduct> products) {
    var progress = progress(jdbc, kind, products.stream().map(ManagedCatalogProduct::getId).toList());
    for (var product : products) {
      var result = progress.get(product.getId());
      product.pricing(result != null && result.complete(), result == null ? 0 : result.priced().size());
    }
  }
}

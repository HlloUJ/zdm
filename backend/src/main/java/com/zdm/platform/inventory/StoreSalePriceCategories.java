package com.zdm.platform.inventory;

import java.math.BigDecimal;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

final class StoreSalePriceCategories {
  private record PriceCategory(Long id, Long parentId, String status, BigDecimal coefficient)
      implements StoreCategoryEligibility.Node {}

  private StoreSalePriceCategories() {}

  static <T> List<T> query(JdbcTemplate jdbc, long store, String scope, RowMapper<T> mapper) {
    return jdbc.query("""
        SELECT category.id, category.parent_id, category.name, category.status, rule.coefficient
        FROM store_categories category LEFT JOIN store_price_rules rule ON rule.store_id=category.store_id
          AND rule.category_id=category.id AND rule.kind='price' AND rule.scope=category.scope
        WHERE category.store_id=? AND category.scope=? ORDER BY category.sort_order, category.id
        """, mapper, store, scope);
  }

  static BigDecimal coefficient(JdbcTemplate jdbc, long store, String scope, long categoryId) {
    var categories = query(jdbc, store, scope, (row, index) -> new PriceCategory(
        row.getLong("id"), row.getObject("parent_id", Long.class), row.getString("status"), row.getBigDecimal("coefficient")));
    if (!StoreCategoryEligibility.usableLeaves(categories).contains(categoryId)) return null;
    for (var category : categories) {
      if (category.id() == categoryId) return category.coefficient();
    }
    return null;
  }
}

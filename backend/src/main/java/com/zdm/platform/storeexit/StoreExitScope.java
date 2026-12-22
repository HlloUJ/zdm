package com.zdm.platform.storeexit;

import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;

/** Parent identifiers are captured before deletion, so validation cannot lose orphan children. */
public record StoreExitScope(long storeId, long tenantId, Map<String, List<Long>> parentIds, List<String> productVersions) {
  public StoreExitScope {
    parentIds = Map.copyOf(parentIds);
    productVersions = List.copyOf(productVersions);
  }

  public static StoreExitScope capture(JdbcTemplate jdbc, long storeId, long tenantId) {
    Map<String, List<Long>> ids = new java.util.LinkedHashMap<>();
    for (String table : List.of("store_sales_order_receipts", "store_bundles", "store_services", "store_customers",
        "account_identities", "roles", "employee_invites", "suppliers",
        "store_finished_operation_logs", "store_accessory_operation_logs")) {
      ids.put(table, List.copyOf(jdbc.queryForList("SELECT id FROM " + table + " WHERE store_id=? ORDER BY id",
          Long.class, storeId)));
    }
    // A purge and reselection between preview and confirmation invalidates the existing exit plan.
    List<String> productVersions = new java.util.ArrayList<>();
    for (String table : List.of("store_finished_products", "store_accessory_products")) {
      String product = StoreExitMediaDomains.productColumn(table);
      productVersions.addAll(jdbc.queryForList("SELECT CONCAT(?, '/', " + product + ", '/', edit_version) FROM "
          + table + " WHERE store_id=? AND tenant_id=? ORDER BY " + product, String.class, table, storeId, tenantId));
    }
    ids.put("store_selection_batches", List.copyOf(jdbc.queryForList(
        "SELECT id FROM store_selection_batches WHERE tenant_id=? AND store_id=? ORDER BY id",
        Long.class, tenantId, storeId)));
    ids.put("store_sales_orders", List.copyOf(jdbc.queryForList(
        "SELECT id FROM store_sales_orders WHERE tenant_id=? AND store_id=? ORDER BY id",
        Long.class, tenantId, storeId)));
    ids.put("store_customer_followups", List.copyOf(jdbc.queryForList("""
        SELECT f.id FROM store_customer_followups f JOIN store_customers c ON c.id=f.customer_id
        WHERE c.store_id=? ORDER BY f.id
        """, Long.class, storeId)));
    return new StoreExitScope(storeId, tenantId, ids, productVersions);
  }

  public List<Long> ids(String table) {
    return parentIds.getOrDefault(table, List.of());
  }
}

package com.zdm.platform.inventory;

import org.springframework.jdbc.core.JdbcTemplate;

/** Called under the product write lock, in the same transaction as the validated inventory update. */
enum ProductStockState {
  FINISHED("finished_products"), ACCESSORY("accessory_products"), SLAB("slab_inventory");

  private final String table;
  ProductStockState(String table) { this.table = table; }

  void changing(JdbcTemplate jdbc, long id, Integer before, Integer after) {
    if (before == null || after == null || (before == 0) == (after == 0)) { return; }
    if (after == 0) {
      jdbc.update("UPDATE " + table + " SET sold_out_supply_state=source_status,"
          + "sold_out_operations_state=IF(operations_deleted, IF(operations_received, 'purged', NULL), status) WHERE id=?", id);
    } else {
      jdbc.update("UPDATE " + table + " SET sold_out_supply_state=NULL, sold_out_operations_state=NULL WHERE id=?", id);
    }
  }
}

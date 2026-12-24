package com.zdm.platform.inventory;

import java.util.List;

/** Business actions available in the current product logs. */
final class ProductLogTypeFilter {
  static final String STORE_ACTIONS = """
      (LEFT(operation_type, 7) <> 'SOURCE_'
       AND LEFT(operation_type, 11) <> 'OPERATIONS_'
       AND operation_type <> 'REENTRY')
      """.strip();

  // Older arrival logs may have a prior status. Their warehouse pricing snapshot identifies the receipt.
  private static final String OPERATIONS_ARRIVAL = """
      (operation_type = 'REENTRY' OR
       (after_status = 'warehouse' AND
        (operation_type = 'SOURCE_SHELF' OR
         (operation_type = 'SOURCE_SYNC' AND JSON_UNQUOTE(JSON_EXTRACT(change_details, '$."来源状态".after')) = 'selling')) AND
        (before_status IS NULL OR
         JSON_CONTAINS_PATH(change_details, 'one', '$."入仓价格"', '$."层级价格".complete', '$."价格层级".complete'))))
      """.strip();
  static final String OPERATIONS_ACTIONS = """
      ((%s AND (operation_type <> 'PRICE_UPDATE' OR COALESCE(operation_source, '') <> 'SUPPLY_CHAIN'))
       OR %s)
      """.formatted(STORE_ACTIONS, OPERATIONS_ARRIVAL).strip();

  // An operator can audit the actual source event and older operations records.
  // Purchasing does not inherit the dedicated pricing feed.
  static String visibility(String client) {
    if ("admin".equals(client)) {
      return "(business_client_code='supply-chain' OR (business_client_code='admin' AND " + OPERATIONS_ACTIONS + "))";
    }
    if ("supply-chain".equals(client)) {
      return "(business_client_code='supply-chain' AND operation_type<>'PRICE_UPDATE')";
    }
    return "1=0";
  }

  private ProductLogTypeFilter() {}

  static void add(List<String> conditions, List<Object> arguments, String type) {
    if (type == null || type.isBlank()) { return; }
    switch (type.trim()) {
      case "SOURCE_SHELF" -> conditions.add(OPERATIONS_ARRIVAL);
      case "RESTORE" -> conditions.add("operation_type IN ('RESTORE','RESTORE_WAREHOUSE','RESTORE_RECYCLE')");
      case "UPDATE" -> conditions.add("(operation_type='UPDATE' OR (operation_type='PRICE_UPDATE' AND operation_source='MANUAL'))");
      default -> {
        conditions.add("operation_type=?");
        arguments.add(type.trim());
      }
    }
  }
}

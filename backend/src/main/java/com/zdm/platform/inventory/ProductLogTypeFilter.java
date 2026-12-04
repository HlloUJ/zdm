package com.zdm.platform.inventory;

import java.util.List;

/** Group related actions for filters while returning the original log unchanged. */
final class ProductLogTypeFilter {
  private static final String LEGACY_TARGET = "JSON_UNQUOTE(JSON_EXTRACT(change_details, '$.\"来源状态\".after'))";
  private ProductLogTypeFilter() {}

  static void add(List<String> conditions, List<Object> arguments, String type) {
    if (type == null || type.isBlank()) { return; }
    switch (type.trim()) {
      case "SOURCE_SHELF" -> conditions.add("(operation_type IN ('SOURCE_SHELF','REENTRY') OR (operation_type='SOURCE_SYNC' AND " + LEGACY_TARGET + "='selling'))");
      case "SOURCE_OFF_SHELF","SOURCE_DELETE_TO_RECYCLE","SOURCE_PURGE" -> {
        conditions.add("(operation_type=? OR (operation_type IN ('SOURCE_SYNC','SOURCE_DELETE') AND " + LEGACY_TARGET + "=?))");
        arguments.add(type.trim());
        arguments.add(switch (type.trim()) { case "SOURCE_OFF_SHELF" -> "offShelf"; case "SOURCE_PURGE" -> "purged"; default -> "recycle"; });
      }
      case "RESTORE" -> conditions.add("operation_type IN ('RESTORE','RESTORE_WAREHOUSE','RESTORE_RECYCLE')");
      case "UPDATE" -> conditions.add("(operation_type='UPDATE' OR (operation_type='PRICE_UPDATE' AND operation_source='MANUAL'))");
      default -> {
        conditions.add("operation_type=?");
        arguments.add(type.trim());
      }
    }
  }
}

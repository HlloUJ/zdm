package com.zdm.platform.inventory;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** A state label belongs to its source. Neither label grants or removes local actions. */
public record ProductUpstreamState(String source, String state) {
  private static final Set<String> STATES = Set.of("selling", "warehouse", "recycle", "purged");

  static boolean flag(Object value) {
    return Boolean.TRUE.equals(value) || value instanceof Number number && number.intValue() != 0;
  }

  static List<ProductUpstreamState> labels(String supply, String operations) {
    var result = new ArrayList<ProductUpstreamState>(2);
    if (supply != null && STATES.contains(supply)) { result.add(new ProductUpstreamState("supply-chain", supply)); }
    if (operations != null && STATES.contains(operations)) { result.add(new ProductUpstreamState("admin", operations)); }
    return List.copyOf(result);
  }

  static List<ProductUpstreamState> forStore(Map<String, Object> product) {
    if (product.get("total_stock") instanceof Number number && number.intValue() == 0) {
      return labels((String) product.get("sold_out_supply_state"), (String) product.get("sold_out_operations_state"));
    }
    String operations = flag(product.get("operations_deleted")) ? "purged" : (String) product.get("status");
    return labels((String) product.get("source_status"), operations);
  }

  static String receiptSummary(boolean reentry) {
    return reentry ? "供应链已上架该商品，重新进入运营仓库" : "供应链已上架该商品，首次进入运营仓库";
  }
}

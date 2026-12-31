package com.zdm.platform.inventory;

import java.util.Map;

/** Store listings keep the merchant's intent. Only effective availability follows the source. */
final class StoreSupply {
  private StoreSupply() {}

  static String available(String kind, String alias) {
    if (!kind.equals("finished") && !kind.equals("accessory")) throw new IllegalArgumentException("商品类型不正确");
    return "EXISTS(SELECT 1 FROM " + kind + "_product_variants v WHERE v." + kind + "_product_id=" + alias
        + ".id AND v.spec_deleted=FALSE AND ((v.inventory_opened AND v.stock>0) OR v.allow_oversell=TRUE)"
        + " AND NOT EXISTS(SELECT 1 FROM catalog_spec_tasks t WHERE t.product_kind='" + kind
        + "' AND t.product_id=" + alias + ".id AND t.store_id=0 AND t.sku_id=v.id AND t.task_state='pricing' AND t.handled=FALSE))";
  }

  static String projection(String kind) {
    return "SELECT p.*," + available(kind, "p") + " AS available_sku FROM " + kind + "_products p";
  }

  static boolean soldOut(Map<String, Object> source) {
    return ProductUpstreamState.flag(source.get("supply_sold_out")) || "soldOut".equals(source.get("source_status"))
        || (SupplyAvailability.total(source) instanceof Number n && n.intValue() == 0
            && !ProductUpstreamState.flag(source.get("available_sku")));
  }

  static boolean listed(Map<String, Object> source) {
    return source != null && "selling".equals(source.get("source_status"))
        && !soldOut(source) && ProductUpstreamState.flag(source.get("available_sku"));
  }

  static String effective(Map<String, Object> source, String local) {
    if (soldOut(source)) return "soldOut";
    if ("recycle".equals(local)) return local;
    if ("selling".equals(local) && !listed(source)) return "warehouse";
    return local;
  }
}

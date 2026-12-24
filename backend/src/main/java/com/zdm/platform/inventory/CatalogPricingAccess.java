package com.zdm.platform.inventory;

import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.security.access.AccessDeniedException;

/** Price tabs are independent from merchandise-edit and publishing permissions. */
final class CatalogPricingAccess {
  private CatalogPricingAccess() {}

  static boolean canRead(PermissionGuard guard, String prefix) {
    return "supply-chain".equals(guard.identity().clientCode())
        && List.of("all","pending","priced").stream().anyMatch(tab -> guard.hasPermission(prefix + "." + tab + ".view"));
  }

  static void requireList(PermissionGuard guard, String prefix) {
    if (!canRead(guard, prefix)) throw new AccessDeniedException("无权查看商品定价");
    guard.requireDataPermission();
  }

  static boolean visible(PermissionGuard guard, String prefix, ManagedCatalogProduct item) {
    return item != null && List.of("warehouse","selling").contains(item.effectiveState(true))
        && (guard.hasPermission(prefix + ".all.view") || guard.hasPermission(prefix + "." + item.getPricingStatus() + ".view"));
  }

  static void requireWrite(PermissionGuard guard, String prefix, ManagedCatalogProduct item, String action) {
    requireList(guard, prefix);
    if (visible(guard, prefix, item)) {
      for (String tab : List.of("all", item.getPricingStatus())) {
        if (guard.hasPermission(prefix + "." + tab + ".view") && guard.hasPermission(prefix + "." + tab + "." + action)) return;
      }
    }
    throw new AccessDeniedException("商品状态已变化或无权定价");
  }
}

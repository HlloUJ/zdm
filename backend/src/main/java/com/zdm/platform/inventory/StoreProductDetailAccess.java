package com.zdm.platform.inventory;

import com.zdm.platform.security.PermissionGuard;

import java.util.List;
import java.util.function.Function;
import java.util.function.Supplier;

/** The store product detail grant also applies when details are opened from a bundle. */
public final class StoreProductDetailAccess {
  public static final String FINISHED = "store.finished-stock-management";
  public static final String ACCESSORY = "store.accessory-management";

  private StoreProductDetailAccess() {}

  public static <T> T read(PermissionGuard guard, String module, Supplier<T> read,
      Function<T, String> status) {
    guard.requireView(module);
    guard.requireDataPermission();
    T product = read.get();
    String scope = scope(status.apply(product));
    guard.requirePermission(module + "." + scope + ".view");
    String operation = List.of("warehouse", "selling").contains(scope) ? "edit" : "detail";
    guard.requirePermission(module + "." + scope + "." + operation);
    return product;
  }

  public static String scope(String status) {
    return "soldOut".equals(status) ? "sold-out" : status;
  }
}

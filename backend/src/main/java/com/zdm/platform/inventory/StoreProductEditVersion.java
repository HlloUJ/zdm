package com.zdm.platform.inventory;

import java.util.Map;

/** The client submits the version read when it opened or selected this product. */
final class StoreProductEditVersion {
  private static final String STALE = "该商品已重新选入，请刷新后再操作";
  private StoreProductEditVersion() {}

  static String required(String version) {
    if (version == null || version.isBlank()) throw new IllegalArgumentException(STALE);
    return version;
  }

  static Map<Long,String> batch(Map<Long,String> versions) {
    return versions == null ? Map.of() : versions;
  }

  static String forProduct(Map<Long,String> versions, Long productId) {
    return required(batch(versions).get(productId));
  }

  static void verify(Map<String,Object> lockedProduct, String expected) {
    if (expected != null && !expected.equals(lockedProduct.get("edit_version"))) {
      throw new IllegalArgumentException(STALE);
    }
  }
}

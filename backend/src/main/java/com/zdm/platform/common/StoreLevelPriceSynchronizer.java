package com.zdm.platform.common;

public interface StoreLevelPriceSynchronizer {
  void syncEnabledStoreLevel(Long levelId);

  default void pricingLevelAdded(Long levelId, String name, boolean restored) {
    if (restored) syncEnabledStoreLevel(levelId);
  }

  default void pricingLevelRemoved(Long levelId, String name) {}
}

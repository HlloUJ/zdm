package com.zdm.platform.common;

import java.util.List;

public interface StoreLevelPriceSynchronizer {
  String commodity();

  void syncEnabledStoreLevel(Long levelId);

  default void pricingLevelAdded(Long levelId, String name, boolean restored) {
    if (restored) syncEnabledStoreLevel(levelId);
  }

  default void pricingLevelRemoved(Long levelId, String name, List<StoreLevelPricingDirectory.Level> columns) {}
}

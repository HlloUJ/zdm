package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/** Only SKU membership and the store's own partnership prices affect its selling prices. */
record StoreSalePriceBasis(Set<Long> skus, Map<Long, BigDecimal> partnerPrices) {
  static StoreSalePriceBasis from(JsonNode snapshot, Long level) {
    Set<Long> skus = new HashSet<>();
    snapshot.path("销售规格").forEach(sku -> skus.add(sku.path("skuId").asLong()));
    Map<Long, BigDecimal> prices = new HashMap<>();
    for (JsonNode row : snapshot.path("层级价格")) {
      if (level != null && row.path("storeLevelId").asLong() == level && row.path("price").isNumber()) {
        prices.put(row.path("skuId").asLong(), row.path("price").decimalValue().stripTrailingZeros());
      }
    }
    return new StoreSalePriceBasis(skus, prices);
  }
}

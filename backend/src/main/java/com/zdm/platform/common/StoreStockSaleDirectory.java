package com.zdm.platform.common;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

/** Store-scoped readings of products and priced specifications for sales consumers. */
public interface StoreStockSaleDirectory {
  enum Kind { FINISHED, ACCESSORY }
  record Sku(Long id, String label, Integer stock, BigDecimal unitPrice) {}
  record Product(long id, String name, String category, String imageUrl, List<Sku> skus) {}

  List<Long> matchingIds(Kind kind, String keyword);

  List<Product> availableProducts(Kind kind, Set<Long> productIds);
}

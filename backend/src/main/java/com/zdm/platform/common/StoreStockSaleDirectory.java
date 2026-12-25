package com.zdm.platform.common;

import java.math.BigDecimal;
import java.util.List;
import java.util.Set;

/** Store-scoped readings of products and priced specifications for sales consumers. */
public interface StoreStockSaleDirectory {
  enum Kind { FINISHED, ACCESSORY }
  record Sku(Long id, String label, Integer stock, BigDecimal unitPrice, String imageUrl, boolean allowOversell) {
    public Sku(Long id, String label, Integer stock, BigDecimal unitPrice, String imageUrl) {
      this(id, label, stock, unitPrice, imageUrl, false);
    }
  }
  record Product(long id, String name, String category, String imageUrl, List<Sku> skus) {}

  enum ListingState { SELLING, OFF_SHELF, WAREHOUSE, RECYCLE }
  record Listing(Product product, ListingState state) {}

  /** Includes unavailable store listings for cashier drafts and diagnostics only. */
  List<Listing> cashierListings(Kind kind, Set<Long> productIds);

  List<Long> matchingIds(Kind kind, String keyword);

  /** Store listings with the stock and price of each specification maintained by this store. */
  List<Product> listedProducts(Kind kind, Set<Long> productIds);
}

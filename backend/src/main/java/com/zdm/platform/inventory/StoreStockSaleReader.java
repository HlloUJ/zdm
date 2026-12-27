package com.zdm.platform.inventory;

import com.zdm.platform.common.StoreStockSaleDirectory;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class StoreStockSaleReader implements StoreStockSaleDirectory {
  private final JdbcTemplate jdbc;
  private final CityPartnerStoreScope scopes;
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessories;

  StoreStockSaleReader(JdbcTemplate jdbc, CityPartnerStoreScope scopes,
      StoreFinishedProductService finished, StoreAccessoryProductService accessories) {
    this.jdbc = jdbc;
    this.scopes = scopes;
    this.finished = finished;
    this.accessories = accessories;
  }

  @Override
  public List<Long> matchingIds(Kind kind, String keyword) {
    var store = scopes.require();
    String type = kind.name().toLowerCase(Locale.ROOT);
    String query = """
        SELECT p.id FROM store_%1$s_products l JOIN %1$s_products p ON p.id=l.%1$s_product_id
        WHERE l.tenant_id=? AND l.store_id=? AND l.status='selling' AND p.source_status='selling' AND p.supply_sold_out=FALSE
          AND (LOCATE(?, p.name)>0 OR LOCATE(?, CAST(p.id AS CHAR))>0)
        ORDER BY l.created_at DESC, p.id DESC
        """.formatted(type);
    return jdbc.queryForList(query, Long.class, store.tenantId(), store.storeId(), keyword, keyword);
  }

  @Override
  public List<Product> listedProducts(Kind kind, Set<Long> productIds) {
    return cashierListings(kind, productIds).stream()
        .filter(item -> item.state() == ListingState.SELLING).map(Listing::product).toList();
  }

  static boolean listedAtSource(String status, Map<String, Object> source) {
    return "selling".equals(status) && "selling".equals(source.get("source_status"))
        && !ProductUpstreamState.flag(source.get("supply_sold_out"));
  }

  private static ListingState state(String status, String entry, boolean returned) {
    if ("selling".equals(status) && !returned) return ListingState.SELLING;
    if ("recycle".equals(status)) return ListingState.RECYCLE;
    return "offShelf".equals(entry) ? ListingState.OFF_SHELF : ListingState.WAREHOUSE;
  }

  @Override
  public List<Listing> cashierListings(Kind kind, Set<Long> productIds) {
    if (productIds.isEmpty()) return List.of();
    return switch (kind) {
      case FINISHED -> finished.cashierListings(productIds).stream()
          .map(p -> new Listing(new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.priced() ? s.salePrice() : null,
                      imageUrl(s.specImage()), s.allowOversell()))
                  .toList()),
              state(p.effectiveStatus(), p.warehouseEntryType(), p.returnedToWarehouse())))
          .toList();
      case ACCESSORY -> accessories.cashierListings(productIds).stream()
          .map(p -> new Listing(new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.priced() ? s.salePrice() : null,
                      imageUrl(s.specImage()), s.allowOversell()))
                  .toList()),
              state(p.effectiveStatus(), p.warehouseEntryType(), p.returnedToWarehouse())))
          .toList();
    };
  }

  // The store catalog has already resolved the SKU photo under the current store's scope.
  private static String imageUrl(CatalogSpecImage image) {
    return image == null ? null : image.url();
  }
}

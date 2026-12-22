package com.zdm.platform.inventory;

import com.zdm.platform.common.StoreStockSaleDirectory;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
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
        WHERE l.tenant_id=? AND l.store_id=? AND l.status='selling'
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

  private static ListingState state(String status, String entry, boolean returned) {
    if ("selling".equals(status) && !returned) return ListingState.SELLING;
    if ("recycle".equals(status)) return ListingState.RECYCLE;
    return "offShelf".equals(entry) ? ListingState.OFF_SHELF : ListingState.WAREHOUSE;
  }

  @Override
  public List<Listing> cashierListings(Kind kind, Set<Long> productIds) {
    if (productIds.isEmpty()) return List.of();
    var images = specImages(kind, productIds);
    return switch (kind) {
      case FINISHED -> finished.bundleListings(productIds).stream()
          .map(p -> new Listing(new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              listedSkus(p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.salePrice(),
                      image(images.get(p.productId()), s.skuId(), s.displayMode(), s.specGroupIds())))
                  .toList(), p.specChanges())),
              state(p.status(), p.warehouseEntryType(), p.returnedToWarehouse())))
          .toList();
      case ACCESSORY -> accessories.bundleListings(productIds).stream()
          .map(p -> new Listing(new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              listedSkus(p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.salePrice(),
                      image(images.get(p.productId()), s.skuId(), s.displayMode(), s.specGroupIds())))
                  .toList(), p.specChanges())),
              state(p.status(), p.warehouseEntryType(), p.returnedToWarehouse())))
          .toList();
    };
  }

  // Public SKU and group references are owned by the product. Only resolve this store's listings.
  private Map<Long, Map<String, String>> specImages(Kind kind, Set<Long> productIds) {
    var store = scopes.require();
    String type = kind.name().toLowerCase(Locale.ROOT);
    var result = new LinkedHashMap<Long, Map<String, String>>();
    var args = new ArrayList<Object>(List.of(store.tenantId(), store.storeId(), kind.name() + "_PRODUCT"));
    args.addAll(productIds);
    jdbc.query("""
        SELECT r.business_id, r.field_key, a.public_id
        FROM store_%1$s_products l JOIN media_references r ON r.business_id=l.%1$s_product_id
        JOIN media_assets a ON a.id=r.media_id AND a.access_level='public' AND a.media_type='image'
          AND a.status<>'deleted'
        WHERE l.tenant_id=? AND l.store_id=? AND r.business_domain=? AND r.reference_kind='BUSINESS'
          AND (r.field_key LIKE 'specSku:%%' OR r.field_key LIKE 'specGroup:%%')
          AND r.business_id IN (%2$s)
        """.formatted(type, String.join(",", Collections.nCopies(productIds.size(), "?"))), row -> {
          result.computeIfAbsent(row.getLong(1), ignored -> new LinkedHashMap<>())
              .put(row.getString(2), "/api/open/media/" + row.getString(3));
        }, args.toArray());
    return result;
  }

  private static String image(Map<String, String> images, Long sku, String mode, Map<String, String> groups) {
    if (images == null) return null;
    if (!"layered".equals(mode)) return images.get("specSku:" + sku);
    if (groups != null) {
      for (var group : groups.values()) {
        String url = images.get("specGroup:" + group);
        if (url != null) return url;
      }
    }
    return null;
  }

  private static List<Sku> listedSkus(List<Sku> live, List<CatalogSpecChanges.Task> changes) {
    var byId = new LinkedHashMap<Long, Sku>();
    for (Sku sku : live) byId.put(sku.id(), sku);
    // Until this store removes the SKU, use the same saved quantity and price as its editor.
    for (var task : CatalogSpecChanges.pendingRemovals(changes)) {
      if (task.snapshot() == null) continue;
      var variant = task.snapshot().path("variant");
      if (!variant.isObject()) continue;
      var stock = variant.path("stock");
      int quantity = stock.canConvertToExactIntegral() && stock.canConvertToInt() ? stock.intValue() : 0;
      byId.putIfAbsent(task.skuId(), new Sku(task.skuId(), variant.path("variantLabel").asText(null),
          quantity, CatalogSpecChanges.decimal(variant.path("salePrice")),
          variant.path("specImage").path("url").asText(null)));
    }
    return List.copyOf(byId.values());
  }
}

package com.zdm.platform.inventory;

import com.zdm.platform.common.StoreStockSaleDirectory;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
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
    if (productIds.isEmpty()) return List.of();
    return switch (kind) {
      case FINISHED -> finished.bundleListings(productIds).stream()
          .filter(p -> "selling".equals(p.status()) && !p.returnedToWarehouse())
          .map(p -> new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              listedSkus(p.effectiveStatus(), p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.salePrice())).toList(), p.specChanges())))
          .toList();
      case ACCESSORY -> accessories.bundleListings(productIds).stream()
          .filter(p -> "selling".equals(p.status()) && !p.returnedToWarehouse())
          .map(p -> new Product(p.productId(), p.name(), p.storeCategoryName(), p.imageUrl(),
              listedSkus(p.effectiveStatus(), p.skus().stream()
                  .map(s -> new Sku(s.skuId(), s.label(), s.stock(), s.salePrice())).toList(), p.specChanges())))
          .toList();
    };
  }

  private static List<Sku> listedSkus(String effectiveStatus, List<Sku> live, List<CatalogSpecChanges.Task> changes) {
    var byId = new LinkedHashMap<Long, Sku>();
    for (Sku sku : live) {
      byId.put(sku.id(), "selling".equals(effectiveStatus) ? sku : new Sku(sku.id(), sku.label(), 0, sku.unitPrice()));
    }
    // The store still maintains these rows. Archived quantities must never authorize a sale.
    for (var task : CatalogSpecChanges.pendingRemovals(changes)) {
      if (task.snapshot() == null) continue;
      var variant = task.snapshot().path("variant");
      if (!variant.isObject()) continue;
      byId.putIfAbsent(task.skuId(), new Sku(task.skuId(), variant.path("variantLabel").asText(null),
          0, CatalogSpecChanges.decimal(variant.path("salePrice"))));
    }
    return List.copyOf(byId.values());
  }
}

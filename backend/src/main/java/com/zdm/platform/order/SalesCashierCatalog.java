package com.zdm.platform.order;

import com.zdm.platform.common.StoreStockSaleDirectory;
import com.zdm.platform.common.StoreStockSaleDirectory.Kind;
import com.zdm.platform.security.CurrentIdentity;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class SalesCashierCatalog {
  private static final String PATH = "/api/store/sales-orders/cashier";
  static final long MAX_CENTS = 9_007_199_254_740_991L;
  private static final BigDecimal MAX_PRICE = BigDecimal.valueOf(MAX_CENTS, 2);

  record ProductKey(String type, long id) {
    ProductKey {
      if (!Set.of("finished", "accessory", "service").contains(type) || id < 1) {
        throw new IllegalArgumentException("商品标识无效");
      }
    }

    static ProductKey parse(String key) {
      if (key == null || !key.matches("(finished|accessory|service):[1-9][0-9]{0,18}")) {
        throw new IllegalArgumentException("商品标识无效");
      }
      int separator = key.indexOf(':');
      try {
        return new ProductKey(key.substring(0, separator), Long.parseLong(key.substring(separator + 1)));
      } catch (NumberFormatException error) {
        throw new IllegalArgumentException("商品标识无效");
      }
    }

    String value() {
      return type + ":" + id;
    }
  }

  record Spec(String id, List<String> values, Long cents, Integer stock, String specImageUrl, boolean allowOversell) {
    Spec(String id, List<String> values, Long cents, Integer stock, String specImageUrl) {
      this(id, values, cents, stock, specImageUrl, false);
    }
    String description() {
      return String.join(" / ", values);
    }
  }

  record Product(String id, String displayId, String kind, String name, String category, String imageUrl,
                 Long imageId, List<Spec> specs) {}
  record Result(List<Product> products, List<Product> pairings) {}

  private final JdbcTemplate jdbc;
  private final StoreStockSaleDirectory stock;

  SalesCashierCatalog(JdbcTemplate jdbc, StoreStockSaleDirectory stock) {
    this.jdbc = jdbc;
    this.stock = stock;
  }

  Result search(CurrentIdentity store, String keyword, String product) {
    if (product != null) {
      ProductKey key = ProductKey.parse(product);
      Product selected = products(store, Set.of(key)).get(key.value());
      return selected == null ? new Result(List.of(), List.of())
          : new Result(List.of(selected), pairings(store, key));
    }
    String query = keyword == null ? "" : keyword.strip();
    if (query.isEmpty()) return new Result(List.of(), List.of());
    if (query.length() > 200) throw new IllegalArgumentException("查询内容过长");
    Set<ProductKey> found = new LinkedHashSet<>();
    stock.matchingIds(Kind.FINISHED, query).forEach(id -> found.add(new ProductKey("finished", id)));
    stock.matchingIds(Kind.ACCESSORY, query).forEach(id -> found.add(new ProductKey("accessory", id)));
    jdbc.queryForList("""
        SELECT id FROM store_services WHERE tenant_id=? AND store_id=? AND enabled AND deleted_at IS NULL
          AND (LOCATE(?, name)>0 OR LOCATE(?, CAST(id AS CHAR))>0) ORDER BY id DESC
        """, Long.class, store.tenantId(), store.storeId(), query, query)
        .forEach(id -> found.add(new ProductKey("service", id)));
    Map<String, Product> available = products(store, found);
    return new Result(found.stream().map(key -> available.get(key.value()))
        .filter(java.util.Objects::nonNull).toList(), List.of());
  }

  private List<Product> pairings(CurrentIdentity store, ProductKey selected) {
    var members = jdbc.query("""
        SELECT other.member_type, other.product_id
        FROM store_bundles bundle
        JOIN store_bundle_members main ON main.bundle_id=bundle.id
        JOIN store_bundle_members other ON other.bundle_id=bundle.id
        WHERE bundle.tenant_id=? AND bundle.store_id=? AND bundle.shelf='selling'
          AND main.member_type=? AND main.product_id=?
        ORDER BY bundle.id DESC, other.position_index
        """, (row, index) -> new ProductKey(row.getString(1), row.getLong(2)),
        store.tenantId(), store.storeId(), selected.type(), selected.id());
    Set<ProductKey> keys = new LinkedHashSet<>(members);
    keys.remove(selected);
    Map<String, Product> available = products(store, keys);
    return keys.stream().map(key -> available.get(key.value())).filter(java.util.Objects::nonNull).toList();
  }

  Map<String, Product> orderableProducts(CurrentIdentity store, Set<ProductKey> keys) {
    return products(store, keys, true);
  }

  private Map<String, Product> products(CurrentIdentity store, Set<ProductKey> keys) {
    return products(store, keys, false);
  }

  private Map<String, Product> products(CurrentIdentity store, Set<ProductKey> keys, boolean orderOnly) {
    Map<String, Product> result = new LinkedHashMap<>();
    addStockProducts(result, keys, Kind.FINISHED, "finished", "成品现货", orderOnly);
    addStockProducts(result, keys, Kind.ACCESSORY, "accessory", "配件", orderOnly);
    for (Set<Long> ids : batches(keys, "service")) {
      List<Object> parameters = new ArrayList<>(List.of(store.tenantId(), store.storeId()));
      parameters.addAll(ids);
      jdbc.query("""
          SELECT id,name,price,image_id FROM store_services
          WHERE tenant_id=? AND store_id=? AND enabled AND deleted_at IS NULL AND id IN (
          """ + String.join(",", java.util.Collections.nCopies(ids.size(), "?")) + ")", row -> {
            long serviceId = row.getLong("id");
            BigDecimal price = row.getBigDecimal("price");
            if (!priceAvailable(price)) return;
            Long imageId = row.getObject("image_id", Long.class);
            String id = new ProductKey("service", serviceId).value();
            String imageUrl = imageId == null ? null : PATH + "/services/" + serviceId + "/images/" + imageId;
            put(result, new Product(id, Long.toString(serviceId), "服务", row.getString("name"), null,
                imageUrl, imageId, List.of(new Spec(id, List.of("单次服务"), price.movePointRight(2).longValueExact(), null, null))));
          }, parameters.toArray());
    }
    return result;
  }

  private void addStockProducts(Map<String, Product> result, Set<ProductKey> keys, Kind kind, String type,
                                String label, boolean orderOnly) {
    for (Set<Long> ids : batches(keys, type)) {
      for (var product : stock.listedProducts(kind, ids)) {
        String id = new ProductKey(type, product.id()).value();
        put(result, new Product(id, Long.toString(product.id()), label, product.name(),
            product.category(), product.imageUrl(), null, product.skus().stream()
                .filter(spec -> spec.id() != null && (!orderOnly || stockSpecAvailable(spec.stock(), spec.unitPrice()) || spec.allowOversell() && priceAvailable(spec.unitPrice())))
                .map(spec -> sku(id, spec)).toList()));
      }
    }
  }

  // Unlike search, this read must retain the reason a selected line cannot be ordered.
  record Selection(String name, String imageUrl, String unavailable, boolean deleted, Map<String, SelectedSpec> specs) {}
  record SelectedSpec(String description, BigDecimal price, Integer stock, String specImageUrl, boolean allowOversell) {
    SelectedSpec(String description, BigDecimal price, Integer stock, String specImageUrl) {
      this(description, price, stock, specImageUrl, false);
    }
    Long cents() {
      return priceAvailable(price) ? price.movePointRight(2).longValueExact() : null;
    }
  }

  Map<String, Selection> selections(CurrentIdentity store, Set<ProductKey> keys) {
    Map<String, Selection> result = new LinkedHashMap<>();
    for (Kind kind : List.of(Kind.FINISHED, Kind.ACCESSORY)) {
      String type = kind == Kind.FINISHED ? "finished" : "accessory";
      for (var ids : batches(keys, type)) {
        for (var item : stock.cashierListings(kind, ids)) {
          var product = item.product();
          String id = new ProductKey(type, product.id()).value();
          if (item.state() == StoreStockSaleDirectory.ListingState.RECYCLE) {
            result.put(id, new Selection(null, null, "该商品已放入回收站", true, Map.of()));
            continue;
          }
          String reason = item.state() == StoreStockSaleDirectory.ListingState.SELLING ? null : "该商品已放入仓库";
          Map<String, SelectedSpec> specs = new LinkedHashMap<>();
          for (var variant : product.skus()) {
            if (variant.id() == null) continue;
            var spec = sku(id, variant);
            specs.put(spec.id(), new SelectedSpec(spec.description(), variant.unitPrice(), variant.stock(), spec.specImageUrl(), variant.allowOversell()));
          }
          result.put(id, new Selection(product.name(), product.imageUrl(), reason, false, specs));
        }
      }
    }
    for (var ids : batches(keys, "service")) {
      List<Object> args = new ArrayList<>(List.of(store.tenantId(), store.storeId()));
      args.addAll(ids);
      jdbc.query("""
          SELECT id,name,price,image_id,enabled FROM store_services
          WHERE tenant_id=? AND store_id=? AND deleted_at IS NULL AND id IN (
          """ + String.join(",", java.util.Collections.nCopies(ids.size(), "?")) + ")", row -> {
            long serviceId = row.getLong("id");
            String id = new ProductKey("service", serviceId).value();
            Long image = row.getObject("image_id", Long.class);
            boolean enabled = row.getBoolean("enabled");
            String url = image == null || !enabled ? null : PATH + "/services/" + serviceId + "/images/" + image;
            result.put(id, new Selection(row.getString("name"), url, enabled ? null : "服务已停用", false,
                Map.of(id, new SelectedSpec("单次服务", row.getBigDecimal("price"), null, null))));
          }, args.toArray());
    }
    return result;
  }

  private static List<Set<Long>> batches(Set<ProductKey> keys, String type) {
    List<Long> ids = keys.stream().filter(key -> key.type().equals(type)).map(ProductKey::id).toList();
    List<Set<Long>> batches = new ArrayList<>();
    for (int start = 0; start < ids.size(); start += 500) {
      batches.add(new LinkedHashSet<>(ids.subList(start, Math.min(start + 500, ids.size()))));
    }
    return batches;
  }

  private static Spec sku(String product, StoreStockSaleDirectory.Sku sku) {
    String label = sku.label();
    BigDecimal price = sku.unitPrice();
    String name = label == null || label.isBlank() ? "默认规格" : label;
    Long cents = priceAvailable(price) ? price.movePointRight(2).longValueExact() : null;
    return new Spec(product + ":" + sku.id(), List.of(name), cents,
        stockSpecAvailable(sku.stock(), price) ? sku.stock() : 0, sku.imageUrl(), sku.allowOversell() && priceAvailable(price));
  }

  private static boolean stockSpecAvailable(Integer stock, BigDecimal price) {
    return stock != null && stock > 0 && priceAvailable(price);
  }

  private static boolean priceAvailable(BigDecimal price) {
    return price != null && price.signum() >= 0 && price.compareTo(MAX_PRICE) <= 0
        && price.stripTrailingZeros().scale() <= 2;
  }

  private static void put(Map<String, Product> catalog, Product product) {
    if (!product.specs().isEmpty()) catalog.put(product.id(), product);
  }
}

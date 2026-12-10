package com.zdm.platform.bundle;

import com.zdm.platform.inventory.CityPartnerStoreScope.Store;
import com.zdm.platform.inventory.StoreAccessoryProductService;
import com.zdm.platform.inventory.StoreFinishedProductService;
import java.math.BigDecimal;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class BundleCatalog {
  public record Product(String id, String displayId, String kind, String name, String sourceStatus,
                        Long storeCategoryId, String categoryName, String image, List<String> price) {
    boolean available() {
      return availableForCreation() || "仓库中".equals(sourceStatus) || "已售完".equals(sourceStatus);
    }

    boolean availableForCreation() {
      return "已上架".equals(sourceStatus) || "启用".equals(sourceStatus);
    }
  }
  public record Category(String type, long id, Long parentId, String name) {}
  private final JdbcTemplate jdbc;
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessories;

  BundleCatalog(JdbcTemplate jdbc, StoreFinishedProductService finished, StoreAccessoryProductService accessories) {
    this.jdbc=jdbc; this.finished=finished; this.accessories=accessories;
  }
  static String kind(String type) {
    return switch (type) {
      case "finished" -> "成品现货";
      case "accessory" -> "配件";
      case "service" -> "服务";
      default -> throw new IllegalArgumentException("商品类型无效");
    };
  }
  static String key(String type, long id) { return type + ":" + id; }
  static List<String> prices(Long category, List<BigDecimal> values) {
    if (category==null || values.isEmpty() || values.stream().anyMatch(Objects::isNull)) return null;
    return List.of(Collections.min(values).toPlainString(),Collections.max(values).toPlainString());
  }
  static String status(String value) {
    if ("recycle".equals(value)) return "回收站";
    return switch (value) {
      case "warehouse" -> "仓库中";
      case "selling" -> "已上架";
      case "soldOut" -> "已售完";
      default -> "已停用";
    };
  }
  Map<String,Product> products(Store store, Set<String> requested) {
    Map<String,Product> result=new LinkedHashMap<>();
    Set<Long> finishedIds=ids(requested,"finished");
    Set<Long> accessoryIds=ids(requested,"accessory");
    var finishedListings = finished.bundleListings(finishedIds);
    var returnedFinished = returnedToWarehouse(store.storeId(), "store-finished", finishedListings.stream()
        .filter(p -> "warehouse".equals(p.status())).map(StoreFinishedProductService.ProductView::productId).toList());
    for (var p : finishedListings) {
      var product=new Product(key("finished",p.productId()),p.productId().toString(),kind("finished"),p.name(),
          returnedFinished.contains(p.productId()) ? "已放入仓库" : status(p.effectiveStatus()),
          p.storeCategoryId(),p.storeCategoryName(),p.imageUrl(),
          prices(p.storeCategoryId(),p.skus().stream().map(s->s.salePrice()).toList()));
      result.put(product.id(),product);
    }
    var accessoryListings = accessories.bundleListings(accessoryIds);
    var returnedAccessories = returnedToWarehouse(store.storeId(), "store-accessory", accessoryListings.stream()
        .filter(p -> "warehouse".equals(p.status())).map(StoreAccessoryProductService.ProductView::productId).toList());
    for (var p : accessoryListings) {
      var product=new Product(key("accessory",p.productId()),p.productId().toString(),kind("accessory"),p.name(),
          returnedAccessories.contains(p.productId()) ? "已放入仓库" : status(p.effectiveStatus()),
          p.storeCategoryId(),p.storeCategoryName(),p.imageUrl(),
          prices(p.storeCategoryId(),p.skus().stream().map(s->s.salePrice()).toList()));
      result.put(product.id(),product);
    }
    var serviceIds=ids(requested,"service");
    if (serviceIds==null || !serviceIds.isEmpty()) {
      var args=new java.util.ArrayList<Object>(List.of(store.tenantId(),store.storeId()));
      var filter="";
      if (serviceIds!=null) {
        filter=" AND id IN ("+String.join(",",Collections.nCopies(serviceIds.size(),"?"))+")";
        args.addAll(serviceIds);
      }
      jdbc.query("SELECT id,name,price,enabled,deleted_at,image_id FROM store_services WHERE tenant_id=? AND store_id=?"+filter+" ORDER BY id DESC",
          (org.springframework.jdbc.core.RowCallbackHandler) r->{
            String id=key("service",r.getLong("id"));
            BigDecimal price=r.getBigDecimal("price");
            result.put(id,new Product(id,r.getString("id"),kind("service"),r.getString("name"),
                r.getTimestamp("deleted_at")!=null?"删除":r.getBoolean("enabled")?"启用":"停用",null,null,
                r.getObject("image_id")==null?null:"/admin/store-bundles/services/"+r.getLong("id")+"/images/"+r.getLong("image_id"),
                price==null?null:List.of(price.toPlainString(),price.toPlainString())));
          },args.toArray());
    }
    return result;
  }
  private Set<Long> returnedToWarehouse(long storeId, String kind, List<Long> productIds) {
    if (productIds.isEmpty()) return Set.of();

    List<Object> args = new ArrayList<>(List.of(storeId, kind));
    args.addAll(productIds);
    String placeholders = String.join(",", Collections.nCopies(productIds.size(), "?"));
    return new HashSet<>(jdbc.queryForList("""
        SELECT record_id
        FROM product_state_activity
        WHERE store_id = ? AND kind = ? AND business_client_code = 'store' AND state = 'warehouse'
          AND operator_client_code = 'store' AND warehouse_entry_type IN ('offShelf', 'recycleRestore')
          AND record_id IN (%s)
        """.formatted(placeholders), Long.class, args.toArray()));
  }

  private static Set<Long> ids(Set<String> keys,String type) {
    if (keys==null) return null;
    Set<Long> result=new LinkedHashSet<>();
    for (String key:keys) if (key.startsWith(type+":")) result.add(Long.parseLong(key.substring(type.length()+1)));
    return result;
  }
  List<Category> categories(Store store) {
    return jdbc.query("SELECT scope,id,parent_id,name FROM store_categories WHERE store_id=? ORDER BY sort_order,id",
        (r,i)->new Category(r.getString(1),r.getLong(2),r.getObject(3,Long.class),r.getString(4)),store.storeId());
  }
}

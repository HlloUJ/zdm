package com.zdm.platform.bundle;

import com.zdm.platform.inventory.CityPartnerStoreScope.Store;
import com.zdm.platform.inventory.StoreAccessoryProductService;
import com.zdm.platform.inventory.StoreProductDetailAccess;
import com.zdm.platform.security.PermissionGuard;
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
  record StockDetail(Product product, Object information) {}
  private final StoreFinishedProductService finished;
  private final StoreAccessoryProductService accessories;
  private final PermissionGuard permissions;

  BundleCatalog(JdbcTemplate jdbc, StoreFinishedProductService finished, StoreAccessoryProductService accessories,
      PermissionGuard permissions) {
    this.jdbc=jdbc; this.finished=finished; this.accessories=accessories; this.permissions=permissions;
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
    for (var view : readListings(finishedIds, finished::bundleListings)) {
      var product = finishedProduct(view);
      result.put(product.id(), product);
    }
    for (var view : readListings(accessoryIds, accessories::bundleListings)) {
      var product = accessoryProduct(view);
      result.put(product.id(), product);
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
  StockDetail detail(String type, long id) {
    return switch (type) {
      case "finished" -> {
        var view = StoreProductDetailAccess.read(permissions, StoreProductDetailAccess.FINISHED,
            () -> finished.bundleDetail(id), StoreFinishedProductService.ProductView::effectiveStatus);
        yield new StockDetail(finishedProduct(view), view);
      }
      case "accessory" -> {
        var view = StoreProductDetailAccess.read(permissions, StoreProductDetailAccess.ACCESSORY,
            () -> accessories.bundleDetail(id), StoreAccessoryProductService.ProductView::effectiveStatus);
        yield new StockDetail(accessoryProduct(view), view);
      }
      default -> throw new IllegalArgumentException("商品类型无效");
    };
  }

  private static Product finishedProduct(StoreFinishedProductService.ProductView view) {
    return stockProduct("finished", view.productId(), view.name(), view.status(), view.effectiveStatus(), view.returnedToWarehouse(),
        view.storeCategoryId(), view.storeCategoryName(), view.imageUrl(),
        view.skus().stream().map(StoreFinishedProductService.SkuPrice::salePrice).toList());
  }

  private static Product accessoryProduct(StoreAccessoryProductService.ProductView view) {
    return stockProduct("accessory", view.productId(), view.name(), view.status(), view.effectiveStatus(), view.returnedToWarehouse(),
        view.storeCategoryId(), view.storeCategoryName(), view.imageUrl(),
        view.skus().stream().map(StoreAccessoryProductService.SkuPrice::salePrice).toList());
  }

  private static Product stockProduct(String type, long id, String name, String localStatus, String effectiveStatus,
      boolean returned, Long category, String categoryName, String image, List<BigDecimal> sales) {
    String availability = returned ? "已放入仓库" : status("recycle".equals(localStatus) ? localStatus : effectiveStatus);
    return new Product(key(type, id), Long.toString(id), kind(type), name, availability, category, categoryName,
        image, prices(category, sales));
  }

  private static <T> List<T> readListings(Set<Long> ids, java.util.function.Function<Set<Long>, List<T>> read) {
    if (ids == null || ids.size() <= 500) return read.apply(ids);
    List<Long> ordered = new ArrayList<>(ids);
    List<T> result = new ArrayList<>();
    for (int start = 0; start < ordered.size(); start += 500) {
      result.addAll(read.apply(new LinkedHashSet<>(ordered.subList(start, Math.min(start + 500, ordered.size())))));
    }
    return result;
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

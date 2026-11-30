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
    boolean available() { return Set.of("仓库中","已上架","已售完","启用").contains(sourceStatus); }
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
  static String status(String value, boolean unavailable) {
    if ("recycle".equals(value)) return "回收站";
    if (unavailable) return "已停用";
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
    for (var p : finished.bundleListings(finishedIds)) {
      var product=new Product(key("finished",p.id()),p.productId().toString(),kind("finished"),p.name(),
          status(p.effectiveStatus(),p.sourceUnavailable()),p.storeCategoryId(),p.storeCategoryName(),p.imageUrl(),
          prices(p.storeCategoryId(),p.skus().stream().map(s->s.salePrice()).toList()));
      result.put(product.id(),product);
    }
    for (var p : accessories.bundleListings(accessoryIds)) {
      var product=new Product(key("accessory",p.id()),p.productId().toString(),kind("accessory"),p.name(),
          status(p.effectiveStatus(),p.sourceUnavailable()),p.storeCategoryId(),p.storeCategoryName(),p.imageUrl(),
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

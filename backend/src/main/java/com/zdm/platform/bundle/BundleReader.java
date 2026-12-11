package com.zdm.platform.bundle;

import com.zdm.platform.bundle.BundleCatalog.Product;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.inventory.CityPartnerStoreScope.Store;
import java.time.LocalDateTime;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

@Component
public class BundleReader {
  public record Member(Product product, int quantity) {}
  public record Bundle(long id, LocalDateTime createdAt, String shelf, List<Member> members) {}
  public record Hit(Product product, List<Bundle> matches) {}
  public record Page(List<Bundle> bundles, List<Hit> hits, long total, Map<String,Long> counts) {}
  private record Saved(long bundleId, LocalDateTime created, String shelf, String type, long productId,
                       String name,int quantity) {
    String key() { return BundleCatalog.key(type,productId); }
    Product deleted() {
      return new Product(key(),Long.toString(productId),BundleCatalog.kind(type),name,"service".equals(type)?"删除":"彻底删除",null,null,null,null);
    }
  }
  private final NamedParameterJdbcTemplate db;
  private final BundleCatalog catalog;
  private final ObjectMapper json;

  BundleReader(JdbcTemplate jdbc, BundleCatalog catalog, ObjectMapper json) {
    this.db = new NamedParameterJdbcTemplate(jdbc);
    this.catalog = catalog;
    this.json = json;
  }

  private static final String MATCH = """
      FROM store_bundles b JOIN store_bundle_members m ON m.bundle_id=b.id
      WHERE b.store_id=:store AND b.tenant_id=:tenant
      """;
  private static Map<String,Object> scope(Store s) {
    return new HashMap<>(Map.of("store",s.storeId(),"tenant",s.tenantId()));
  }
  private String match(Store store,String tab,String keyword,String selected,Map<String,Object> args,
      Map<String, Product> resolved) {
    if (!Set.of("all","warehouse","selling","recycle").contains(tab)) throw new IllegalArgumentException("套装页签无效");
    args.put("tab",tab);
    String sql=MATCH+("all".equals(tab)?" AND b.shelf<>'recycle'":" AND b.shelf=:tab");
    if (selected!=null && !selected.isBlank()) {
      args.put("key",selected);
      return sql+" AND CONCAT(m.member_type,':',m.product_id)=:key";
    }
    if (!keyword.isBlank()) {
      args.put("term", keyword.strip());
      loadProducts(store, keys(sql, args, ""), resolved);
      Map<String, String> names = new HashMap<>();
      resolved.forEach((key, product) -> {
        if (product != null) names.put(key, product.name());
      });
      try {
        args.put("memberNames", json.writeValueAsString(names));
      } catch (JsonProcessingException error) {
        throw new IllegalStateException("组合套装商品名称无法读取", error);
      }
      sql += """
           AND (LOCATE(:term, COALESCE(JSON_UNQUOTE(JSON_EXTRACT(:memberNames,
             CONCAT('$."',m.member_type,':',m.product_id,'"'))), m.product_name)
             COLLATE utf8mb4_0900_ai_ci)>0 OR LOCATE(:term, CAST(m.product_id AS CHAR))>0)
          """;
    }
    return sql;
  }
  private List<String> keys(String source,Map<String,Object> args,String limit) {
    return db.queryForList("SELECT CONCAT(m.member_type,':',m.product_id) "+source+
        " GROUP BY m.member_type,m.product_id ORDER BY MAX(b.created_at) DESC,m.member_type,m.product_id "+limit,args,String.class);
  }
  private void loadProducts(Store store, Collection<String> keys, Map<String, Product> resolved) {
    var missing = new LinkedHashSet<>(keys);
    missing.removeAll(resolved.keySet());
    if (missing.isEmpty()) return;
    var current = catalog.products(store, missing);
    for (String key : missing) resolved.put(key, current.get(key));
  }

  Bundle find(Store store, long id, Map<String, Product> products) {
    return hydrate(store, List.of(id), products).stream().findFirst()
        .orElseThrow(() -> new IllegalArgumentException("组合套装不存在"));
  }

  private List<Bundle> hydrate(Store store,List<Long> ids,Map<String, Product> products) {
    if (ids.isEmpty()) return List.of();
    var args=scope(store); args.put("ids",ids);
    var rows=db.query("""
        SELECT b.id,b.created_at,b.shelf,m.member_type,m.product_id,m.product_name,m.quantity
        FROM store_bundles b JOIN store_bundle_members m ON m.bundle_id=b.id
        WHERE b.tenant_id=:tenant AND b.store_id=:store AND b.id IN (:ids)
        ORDER BY b.created_at DESC,b.id DESC,m.position_index
        """,args,(r,i)->new Saved(r.getLong(1),r.getTimestamp(2).toLocalDateTime(),r.getString(3),r.getString(4),
            r.getLong(5),r.getString(6),r.getInt(7)));
    loadProducts(store, rows.stream().map(Saved::key).toList(), products);
    Map<Long,Bundle> bundles=new LinkedHashMap<>();
    for (var row:rows) {
      var bundle=bundles.computeIfAbsent(row.bundleId(),k->new Bundle(k,row.created(),row.shelf(),new ArrayList<>()));
      var product = products.get(row.key());
      bundle.members().add(new Member(product == null ? row.deleted() : product, row.quantity()));
    }
    return List.copyOf(bundles.values());
  }
  List<Product> suggest(Store s,String tab,String term) {
    if(term.isBlank()) return List.of();
    var args=scope(s);
    Map<String, Product> current = new HashMap<>();
    String source=match(s,tab,term,null,args,current);
    var ids=keys(source,args,"LIMIT 30");
    if(ids.isEmpty()) return List.of();
    args.put("keys",ids);
    db.query("SELECT m.member_type,m.product_id,m.product_name "+source+
        " AND CONCAT(m.member_type,':',m.product_id) IN (:keys) ORDER BY b.created_at DESC",args,
        (org.springframework.jdbc.core.RowCallbackHandler)r->{
          String type=r.getString(1),key=BundleCatalog.key(type,r.getLong(2));
          current.putIfAbsent(key,new Product(key,r.getString(2),BundleCatalog.kind(type),r.getString(3),
              type.equals("service")?"删除":"彻底删除",null,null,null,null));
        });
    return ids.stream().map(current::get).filter(Objects::nonNull).toList();
  }
  Page search(Store s,String tab,String term,String selected,int page,int pageSize) {
    if(page<1 || (pageSize!=10 && pageSize!=20 && pageSize!=50)) throw new IllegalArgumentException("分页参数无效");
    var args=scope(s);
    Map<String,Long> counts=new HashMap<>(Map.of("warehouse",0L,"selling",0L,"recycle",0L));
    db.query("SELECT shelf,COUNT(*) FROM store_bundles WHERE tenant_id=:tenant AND store_id=:store GROUP BY shelf",args,
        (org.springframework.jdbc.core.RowCallbackHandler)r->counts.put(r.getString(1),r.getLong(2)));
    counts.put("all",counts.get("warehouse")+counts.get("selling"));
    Map<String, Product> products = new HashMap<>();
    String source=match(s,tab,term,selected,args,products);
    args.put("offset",((long)page-1)*pageSize);
    args.put("limit",pageSize);
    boolean grouped=!tab.equals("recycle") && (!term.isBlank()||selected!=null&&!selected.isBlank());
    String distinct=grouped?"m.member_type,m.product_id":"b.id";
    long total=db.queryForObject("SELECT COUNT(DISTINCT "+distinct+") "+source,args,Long.class);
    if(total==0) return new Page(List.of(),List.of(),0,counts);
    String limit="LIMIT :limit OFFSET :offset";
    if(!grouped) {
      var ids=db.queryForList("SELECT b.id "+source+" GROUP BY b.id,b.created_at ORDER BY b.created_at DESC,b.id DESC "+limit,args,Long.class);
      return new Page(hydrate(s,ids,products),List.of(),total,counts);
    }
    var keys=keys(source,args,limit);
    if(keys.isEmpty()) return new Page(List.of(),List.of(),total,counts);
    args.put("keys",keys);
    var ids=db.queryForList("SELECT DISTINCT b.id "+source+" AND CONCAT(m.member_type,':',m.product_id) IN (:keys)",args,Long.class);
    var bundles=hydrate(s,ids,products);
    Map<String,Hit> hits=new HashMap<>();
    Set<String> keySet=new HashSet<>(keys);
    for(var b:bundles) for(var m:b.members()) if(keySet.contains(m.product().id())) {
      hits.computeIfAbsent(m.product().id(),k->new Hit(m.product(),new ArrayList<>())).matches().add(b);
    }
    return new Page(List.of(),keys.stream().map(hits::get).filter(Objects::nonNull).toList(),total,counts);
  }
}

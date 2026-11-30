package com.zdm.platform.bundle;

import com.zdm.platform.bundle.BundleCatalog.Product;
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
  private record Saved(long bundleId, LocalDateTime created, String shelf, String type, long recordId,
                       String displayId,String name,int quantity) {
    String key() { return BundleCatalog.key(type,recordId); }
    Product deleted() {
      return new Product(key(),displayId,BundleCatalog.kind(type),name,"service".equals(type)?"删除":"彻底删除",null,null,null,null);
    }
  }
  private final NamedParameterJdbcTemplate db;
  private final BundleCatalog catalog;
  BundleReader(JdbcTemplate jdbc,BundleCatalog catalog) { this.db=new NamedParameterJdbcTemplate(jdbc); this.catalog=catalog; }

  private static final String MATCH = """
      FROM store_bundles b JOIN store_bundle_members m ON m.bundle_id=b.id
      LEFT JOIN store_finished_products fl ON m.member_type='finished' AND fl.id=m.record_id AND fl.store_id=b.store_id
      LEFT JOIN finished_products fp ON fp.id=fl.finished_product_id
      LEFT JOIN store_accessory_products al ON m.member_type='accessory' AND al.id=m.record_id AND al.store_id=b.store_id
      LEFT JOIN accessory_products ap ON ap.id=al.accessory_product_id
      LEFT JOIN store_services s ON m.member_type='service' AND s.id=m.record_id AND s.store_id=b.store_id
      WHERE b.store_id=:store AND b.tenant_id=:tenant
      """;
  private static Map<String,Object> scope(Store s) {
    return new HashMap<>(Map.of("store",s.storeId(),"tenant",s.tenantId()));
  }
  private String match(Store store,String tab,String keyword,String selected,Map<String,Object> args) {
    if (!Set.of("all","warehouse","selling","recycle").contains(tab)) throw new IllegalArgumentException("套装页签无效");
    args.put("tab",tab);
    String sql=MATCH+("all".equals(tab)?" AND b.shelf<>'recycle'":" AND b.shelf=:tab");
    if (selected!=null && !selected.isBlank()) {
      args.put("key",selected);
      return sql+" AND CONCAT(m.member_type,':',m.record_id)=:key";
    }
    if (!keyword.isBlank()) {
      args.put("term",keyword.strip());
      sql+=" AND (LOCATE(:term,COALESCE(fp.name,ap.name,s.name,m.product_name))>0 OR LOCATE(:term,CAST(m.product_id AS CHAR))>0)";
    }
    return sql;
  }
  private List<String> keys(String source,Map<String,Object> args,String limit) {
    return db.queryForList("SELECT CONCAT(m.member_type,':',m.record_id) "+source+
        " GROUP BY m.member_type,m.record_id ORDER BY MAX(b.created_at) DESC,m.member_type,m.record_id "+limit,args,String.class);
  }
  private List<Bundle> hydrate(Store store,List<Long> ids) {
    if (ids.isEmpty()) return List.of();
    var args=scope(store); args.put("ids",ids);
    var rows=db.query("""
        SELECT b.id,b.created_at,b.shelf,m.member_type,m.record_id,m.product_id,m.product_name,m.quantity
        FROM store_bundles b JOIN store_bundle_members m ON m.bundle_id=b.id
        WHERE b.tenant_id=:tenant AND b.store_id=:store AND b.id IN (:ids)
        ORDER BY b.created_at DESC,b.id DESC,m.position_index
        """,args,(r,i)->new Saved(r.getLong(1),r.getTimestamp(2).toLocalDateTime(),r.getString(3),r.getString(4),
            r.getLong(5),r.getString(6),r.getString(7),r.getInt(8)));
    var products=catalog.products(store,rows.stream().map(Saved::key).collect(java.util.stream.Collectors.toSet()));
    Map<Long,Bundle> bundles=new LinkedHashMap<>();
    for (var row:rows) {
      var bundle=bundles.computeIfAbsent(row.bundleId(),k->new Bundle(k,row.created(),row.shelf(),new ArrayList<>()));
      bundle.members().add(new Member(products.getOrDefault(row.key(),row.deleted()),row.quantity()));
    }
    return List.copyOf(bundles.values());
  }
  List<Bundle> related(Store s,String key) {
    var args=scope(s);
    String from=match(s,"selling","",key,args);
    return hydrate(s,db.queryForList("SELECT b.id "+from+" ORDER BY b.created_at DESC,b.id DESC",args,Long.class));
  }
  List<Product> suggest(Store s,String tab,String term) {
    if(term.isBlank()) return List.of();
    var args=scope(s);
    String source=match(s,tab,term,null,args);
    var ids=keys(source,args,"LIMIT 30");
    if(ids.isEmpty()) return List.of();
    var current=catalog.products(s,new LinkedHashSet<>(ids));
    args.put("keys",ids);
    db.query("SELECT m.member_type,m.record_id,m.product_id,m.product_name "+source+
        " AND CONCAT(m.member_type,':',m.record_id) IN (:keys) ORDER BY b.created_at DESC",args,
        (org.springframework.jdbc.core.RowCallbackHandler)r->{
          String type=r.getString(1),key=BundleCatalog.key(type,r.getLong(2));
          current.putIfAbsent(key,new Product(key,r.getString(3),BundleCatalog.kind(type),r.getString(4),
              type.equals("service")?"删除":"彻底删除",null,null,null,null));
        });
    return ids.stream().map(current::get).filter(Objects::nonNull).toList();
  }
  Page search(Store s,String tab,String term,String selected,int page) {
    if(page<1) throw new IllegalArgumentException("分页参数无效");
    var args=scope(s);
    Map<String,Long> counts=new HashMap<>(Map.of("warehouse",0L,"selling",0L,"recycle",0L));
    db.query("SELECT shelf,COUNT(*) FROM store_bundles WHERE tenant_id=:tenant AND store_id=:store GROUP BY shelf",args,
        (org.springframework.jdbc.core.RowCallbackHandler)r->counts.put(r.getString(1),r.getLong(2)));
    counts.put("all",counts.get("warehouse")+counts.get("selling"));
    String source=match(s,tab,term,selected,args);
    args.put("offset",((long)page-1)*10);
    boolean grouped=!tab.equals("recycle") && (!term.isBlank()||selected!=null&&!selected.isBlank());
    String distinct=grouped?"m.member_type,m.record_id":"b.id";
    long total=db.queryForObject("SELECT COUNT(DISTINCT "+distinct+") "+source,args,Long.class);
    if(total==0) return new Page(List.of(),List.of(),0,counts);
    String limit="LIMIT 10 OFFSET :offset";
    if(!grouped) {
      var ids=db.queryForList("SELECT b.id "+source+" GROUP BY b.id,b.created_at ORDER BY b.created_at DESC,b.id DESC "+limit,args,Long.class);
      return new Page(hydrate(s,ids),List.of(),total,counts);
    }
    var keys=keys(source,args,limit);
    if(keys.isEmpty()) return new Page(List.of(),List.of(),total,counts);
    args.put("keys",keys);
    var ids=db.queryForList("SELECT DISTINCT b.id "+source+" AND CONCAT(m.member_type,':',m.record_id) IN (:keys)",args,Long.class);
    var bundles=hydrate(s,ids);
    Map<String,Hit> hits=new HashMap<>();
    Set<String> keySet=new HashSet<>(keys);
    for(var b:bundles) for(var m:b.members()) if(keySet.contains(m.product().id())) {
      hits.computeIfAbsent(m.product().id(),k->new Hit(m.product(),new ArrayList<>())).matches().add(b);
    }
    return new Page(List.of(),keys.stream().map(hits::get).filter(Objects::nonNull).toList(),total,counts);
  }
}

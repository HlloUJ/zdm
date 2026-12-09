package com.zdm.platform.bundle;

import com.zdm.platform.inventory.CityPartnerStoreScope;
import com.zdm.platform.inventory.CityPartnerStoreScope.Store;
import com.zdm.platform.inventory.StoreSelectionCatalog;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class BundleOperations {
  public record Input(String id,java.math.BigDecimal quantity) {}
  static final String MANAGE="store.bundle-management.manage";
  private final JdbcTemplate db;
  private final CityPartnerStoreScope scopes;
  private final PermissionGuard permissions;
  private final StoreExitTargetService fence;
  private final BundleCatalog catalog;
  BundleOperations(JdbcTemplate db,CityPartnerStoreScope scopes,PermissionGuard permissions,
      StoreExitTargetService fence,BundleCatalog catalog) {
    this.db=db; this.scopes=scopes; this.permissions=permissions; this.fence=fence; this.catalog=catalog;
  }
  Store store() {
    permissions.requirePermission(MANAGE); permissions.requireDataPermission();
    return scopes.require();
  }
  private Store writer(String context) {
    var s=store();
    if(!StoreSelectionCatalog.key(s).equals(context)||!fence.lockStore(s.storeId()))
      throw new AccessDeniedException("门店已变更或不可用，请重新打开组合套装管理");
    return s;
  }
  private String shelf(Store s,long id) {
    return db.queryForList("SELECT shelf FROM store_bundles WHERE tenant_id=? AND store_id=? AND id=? FOR UPDATE",
        String.class,s.tenantId(),s.storeId(),id).stream().findFirst().orElseThrow(()->new IllegalArgumentException("组合套装不存在"));
  }
  static String signature(Collection<String> keys) {
    try {
      String identity=String.join(",",new TreeSet<>(keys));
      return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(identity.getBytes(StandardCharsets.UTF_8)));
    } catch(NoSuchAlgorithmException e) {throw new IllegalStateException(e);}
  }
  static Set<String> validate(List<Input> members) {
    var keys=new LinkedHashSet<String>();
    if(members!=null) for(var m:members) {
      if(m==null||m.id()==null||!m.id().matches("(finished|accessory|service):[1-9][0-9]{0,18}"))
        throw new IllegalArgumentException("商品标识无效");
      try { Long.parseLong(m.id().split(":")[1]); } catch(NumberFormatException e){throw new IllegalArgumentException("商品标识无效");}
      keys.add(m.id());
    }
    if(keys.size()<2) throw new IllegalArgumentException("每套至少包含两款不同商品");
    if(keys.size()!=members.size()) throw new IllegalArgumentException("同一商品不能重复加入");
    for(var m:members) {
      int quantity;
      try {quantity=m.quantity()==null?0:m.quantity().intValueExact();}
      catch(ArithmeticException e) {throw new IllegalArgumentException("默认数量须为正整数");}
      if(quantity<1) throw new IllegalArgumentException("默认数量须为正整数");
      if(m.id().startsWith("service:") && quantity!=1) throw new IllegalArgumentException("服务数量固定为 1");
    }
    return keys;
  }

  @Transactional(isolation=Isolation.READ_COMMITTED)
  public long save(String context,Long id,List<Input> members) {
    var s=writer(context);
    if(id!=null && shelf(s,id).equals("recycle")) throw new IllegalArgumentException("回收站套装不可编辑");
    var keys=validate(members);
    var live=catalog.products(s,keys);
    Map<String,Map<String,Object>> history=new HashMap<>();
    if(id!=null) for(var row:db.queryForList("SELECT member_type,record_id,product_id,product_name FROM store_bundle_members WHERE bundle_id=?",id))
      history.put(row.get("member_type")+":"+row.get("record_id"),row);
    for (String key : keys) {
      if (history.containsKey(key)) continue;
      var product = live.get(key);
      if (product == null || !(id == null ? product.availableForCreation() : product.available())) {
        throw new IllegalArgumentException("商品当前不可挑选");
      }
    }
    try {
      if(id==null) {
        db.update("INSERT INTO store_bundles(tenant_id,store_id,member_signature) VALUES(?,?,?)",s.tenantId(),s.storeId(),signature(keys));
        id=db.queryForObject("SELECT LAST_INSERT_ID()",Long.class);
      } else {
        db.update("UPDATE store_bundles SET member_signature=? WHERE id=? AND store_id=?",signature(keys),id,s.storeId());
        db.update("DELETE FROM store_bundle_members WHERE bundle_id=?",id);
      }
    } catch(DuplicateKeyException e) {throw new IllegalArgumentException("组合已存在",e);}
    int position=0;
    for(var m:members) {
      var product=live.get(m.id());var previous=history.get(m.id());var parts=m.id().split(":");
      db.update("INSERT INTO store_bundle_members(bundle_id,member_type,record_id,product_id,product_name,quantity,position_index) VALUES(?,?,?,?,?,?,?)",
          id,parts[0],Long.parseLong(parts[1]),product==null?previous.get("product_id"):product.displayId(),
          product==null?previous.get("product_name"):product.name(),m.quantity(),position++);
    }
    return id;
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public void change(String context,long id,String action) {
    var s=writer(context);String state=shelf(s,id);
    String next=switch(action) {
      case "shelf" -> {
        if(state.equals("selling")) throw new IllegalArgumentException("已处于上架状态，不能重复上架");
        requireState(state,"warehouse"); yield "selling";
      }
      case "off-shelf" -> {requireState(state,"selling"); yield "warehouse";}
      case "delete" -> {if(state.equals("recycle")) throw new IllegalArgumentException("套装已在回收站"); yield "recycle";}
      case "restore-stock" -> {requireState(state,"recycle"); yield "warehouse";}
      case "purge" -> {requireState(state,"recycle"); yield null;}
      default -> throw new IllegalArgumentException("套装操作无效");
    };
    if(next==null) db.update("DELETE FROM store_bundles WHERE tenant_id=? AND store_id=? AND id=?",s.tenantId(),s.storeId(),id);
    else try {
      db.update("UPDATE store_bundles SET shelf=? WHERE tenant_id=? AND store_id=? AND id=?",next,s.tenantId(),s.storeId(),id);
    } catch(DuplicateKeyException e) { throw new IllegalArgumentException("组合已存在",e); }
  }
  private static void requireState(String state,String expected) {
    if(!state.equals(expected)) throw new IllegalArgumentException("当前套装状态不允许此操作");
  }
  @Transactional(isolation=Isolation.READ_COMMITTED)
  public int clear(String context) {
    var s=writer(context);
    return db.update("DELETE FROM store_bundles WHERE tenant_id=? AND store_id=? AND shelf='recycle'",s.tenantId(),s.storeId());
  }
}

package com.zdm.platform.inventory;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Enrich only records already admitted by the business service's identity and data scope. */
@Service
public class AccessoryStateActivityService {
 @org.springframework.beans.factory.annotation.Autowired
 private com.zdm.platform.storeexit.StoreExitTargetService exitTargets;
 private final JdbcTemplate jdbc;
 public AccessoryStateActivityService(JdbcTemplate jdbc) { this.jdbc=jdbc; }
 @org.springframework.transaction.annotation.Transactional
 public void record(String kind,String business,Long id,String before,String after,Long account,String source) {
  record(kind,business,id,before,after,account,source,null,null,null);
 }
 @org.springframework.transaction.annotation.Transactional
 public void record(String kind,String business,Long id,String before,String after,Long account,String source,String operation,String reason,String detail) {
  if ("store".equals(business)) throw new IllegalArgumentException("门店商品状态需要门店范围");
  write(kind,business,0L,id,before,after,account,source,operation,reason,detail);
 }
 @org.springframework.transaction.annotation.Transactional
 public void recordStore(String kind,long storeId,Long productId,String before,String after,Long account,String source,String operation,String reason,String detail) {
  if (after==null || java.util.Objects.equals(before,after) || !exitTargets.lockProduct("store_accessory_products",storeId,productId)) return;
  write(kind,"store",storeId,productId,before,after,account,source,operation,reason,detail);
 }
 private void write(String kind,String business,long storeId,Long id,String before,String after,Long account,String source,String operation,String reason,String detail) {
  if(after==null || java.util.Objects.equals(before,after)) return;
  var entry=WarehouseEntryInformation.fromEvent(before,after,operation,reason,detail);
  jdbc.update("INSERT INTO product_state_activity(kind,business_client_code,store_id,record_id,state,operator_account_id,operator_client_code,occurred_at,warehouse_entry_type,warehouse_entry_reason,warehouse_entry_detail) VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(6),?,?,?) ON DUPLICATE KEY UPDATE state=?,operator_account_id=?,operator_client_code=?,occurred_at=UTC_TIMESTAMP(6),warehouse_entry_type=?,warehouse_entry_reason=?,warehouse_entry_detail=?",kind,business,storeId,id,after,account,source,entry.type(),entry.reason(),entry.detail(),after,account,source,entry.type(),entry.reason(),entry.detail());
 }
 public <T extends StateActivityAware> List<T> attach(String kind,String business,List<T> records) {
  if(records.isEmpty()) { return records; }
  String placeholders=records.stream().map(item -> "?").collect(Collectors.joining(","));
  var args=new java.util.ArrayList<Object>(); args.add(kind); args.add(business);
  records.forEach(item -> args.add(item.getId()));
  Map<Long,Map<String,Object>> activity=jdbc.queryForList("SELECT a.*,CASE WHEN a.operator_account_id IS NOT NULL THEN COALESCE(account.display_name,exited.display_name_at_exit,'账号已不可用') WHEN a.operator_client_code='system' THEN '系统' WHEN a.operator_client_code='external-api' THEN '外部系统' ELSE NULL END AS operator_name FROM product_state_activity a LEFT JOIN accounts account ON account.id=a.operator_account_id LEFT JOIN store_exit_actor_snapshots exited ON exited.account_id=a.operator_account_id WHERE a.store_id=0 AND a.kind=? AND a.business_client_code=? AND a.record_id IN ("+placeholders+")",args.toArray()).stream().collect(Collectors.toMap(row -> ((Number)row.get("record_id")).longValue(),row -> row));
  records.forEach(item -> {
   item.setWarehouseEntryType(null); item.setWarehouseEntryReason(null); item.setWarehouseEntryDetail(null);
   if (item instanceof ManagedCatalogProduct catalog) { catalog.presentFor(business); }
   var row=activity.get(item.getId());
   String state = item instanceof ManagedCatalogProduct catalog ? catalog.getEffectiveStatus() : item.getStatus();
   if(row==null || !java.util.Objects.equals(state,row.get("state"))) { return; }
   item.setStateOperatedAt(StateActivityTime.read(row.get("occurred_at")));
   item.setStateOperatorName((String)row.get("operator_name"));
   if ("warehouse".equals(state)) {
    item.setWarehouseEntryType(WarehouseEntryInformation.currentType((String)row.get("warehouse_entry_type"),business));
    item.setWarehouseEntryReason((String)row.get("warehouse_entry_reason"));
    item.setWarehouseEntryDetail((String)row.get("warehouse_entry_detail"));
   }
  });
  return records;
 }
}

package com.zdm.platform.inventory;

import com.zdm.platform.common.FieldValidationException;

import com.zdm.platform.common.OperationBlockedException;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.security.CurrentIdentityProvider;
import com.zdm.platform.security.DataScope;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.SimpleJdbcInsert;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Coordinates source availability and the independent operations record in one transaction. */
@Service
public class ProductLifecycleService {
  public enum Kind {
    FINISHED("finished_products", "finished_product_prices", "finished_product_id", "finished_operation_logs", "product_id", "product_name", "merchant_code", "sku", "finished"),
    SLAB("slab_inventory", "slab_prices", "slab_id", "slab_operation_logs", "slab_id", "slab_name", "slab_serial_no", "serial_no", "slab");
    final String table, prices, priceKey, logs, logKey, logName, logCode, code, config;
    Kind(String table, String prices, String priceKey, String logs, String logKey, String logName, String logCode, String code, String config) {
      this.table=table; this.prices=prices; this.priceKey=priceKey; this.logs=logs;
      this.logKey=logKey; this.logName=logName; this.logCode=logCode; this.code=code; this.config=config;
    }
  }
  @org.springframework.beans.factory.annotation.Autowired
  private ProductStateActivityService stateActivities;
  private final FinishedProductArrivalLogService arrivalLogs;
  private final SlabOperationLogService slabLogs;
  private final JdbcTemplate jdbc;
  private final CurrentIdentityProvider identities;
  private final ObjectMapper json;
  private final org.mybatis.spring.SqlSessionTemplate sqlSession;
  public ProductLifecycleService(JdbcTemplate jdbc, CurrentIdentityProvider identities, ObjectMapper json,
      org.mybatis.spring.SqlSessionTemplate sqlSession, FinishedProductArrivalLogService arrivalLogs,
      SlabOperationLogService slabLogs) {
    this.slabLogs=slabLogs;
    this.arrivalLogs=arrivalLogs;
    this.sqlSession=sqlSession;
    this.jdbc=jdbc; this.identities=identities; this.json=json;
  }
  public boolean isSupplyChain() { return "supply-chain".equals(identities.require().clientCode()); }
  public String prefix(String module) { return (isSupplyChain() ? "supply-chain." : "admin.") + module; }
  public void requireSupplyChain() {
    if (!isSupplyChain()) { throw new AccessDeniedException("来源商品只能由供应链维护"); }
  }
  public static boolean unavailable(String status) { return !"selling".equals(status) && !"soldOut".equals(status); }
  public static String sourceBlockMessage(String status, String retainedReason) {
    if (!unavailable(status)) { return null; }
    String reason = switch (status) {
      case "offShelf" -> "OFF_SHELF";
      case "recycle" -> "DELETE_TO_RECYCLE";
      case "purged" -> "PURGE";
      default -> retainedReason;
    };
    return switch (reason == null ? "" : reason) {
      case "OFF_SHELF" -> "该商品已被供应链下架";
      case "DELETE_TO_RECYCLE" -> "该商品已被供应链删除至回收站";
      case "PURGE" -> "该商品已被供应链彻底删除";
      default -> "上游商品不可用";
    };
  }
  public void requireOperational(String source, Boolean deleted) {
    if (Boolean.TRUE.equals(deleted)) { throw new OperationBlockedException("运营商品已被彻底删除"); }
  }
  public void requireFinishedOperational(FinishedProduct product) {
    requireOperational(product.getSourceStatus(), product.getOperationsDeleted());
  }
  public void requireSlabOperational(SlabInventory item) {
    requireOperational(item.getSourceStatus(), item.getOperationsDeleted());
  }
  public Map<String,Object> lock(Kind kind, Long id) {
    var rows=jdbc.queryForList("SELECT * FROM "+kind.table+" WHERE id=? FOR UPDATE", id);
    if (rows.isEmpty()) { throw new IllegalArgumentException("商品不存在或已被彻底删除"); }
    var row=rows.getFirst();
    DataScope.requireAccess(identities.require(), row.get("created_by_account_id") instanceof Number n ? n.longValue() : null);
    return row;
  }
  private boolean deleted(Map<String,Object> row) {
    Object value=row.get("operations_deleted");
    return Boolean.TRUE.equals(value) || value instanceof Number n && n.intValue()!=0;
  }
  @Transactional
  public void checkSourceTransition(Kind kind, Long id, String target) {
    requireSupplyChain();
    var row = lock(kind, id);
    validateSourceTransition(kind, id, row, target, current(kind, id, row), true);
  }

  private SupplyAvailability.Current current(Kind kind, Long id, Map<String,Object> row) {
    return kind == Kind.SLAB
        ? new SupplyAvailability.Current((String) row.get("source_status"), !soldOut(kind, row))
        : SupplyAvailability.current(jdbc, kind.table, id, row);
  }

  private void validateSourceTransition(Kind kind, Long id, Map<String,Object> row, String target,
      SupplyAvailability.Current current, boolean recovery) {
    String source = current.source();
    if (("purged".equals(target) && soldOut(kind, row))
        || (!current.available() && (kind == Kind.SLAB || !"recycle".equals(source)))) {
      throw new OperationBlockedException("统一库存已售完，不能改变商品状态");
    }
    boolean allowed = switch (source) {
      case "warehouse" -> List.of("selling", "recycle").contains(target);
      case "selling" -> List.of("offShelf", "recycle").contains(target);
      case "recycle" -> List.of("warehouse", "purged").contains(target);
      case "soldOut" -> recovery && kind != Kind.SLAB && List.of("warehouse", "selling").contains(target);
      default -> false;
    };
    if (!allowed) { throw new OperationBlockedException("当前供应链状态不允许此操作"); }
    if ("selling".equals(target)) { validateSourceReady(kind, id, row); }
  }

  @Transactional
  public boolean sourceTransition(Kind kind, Long id, String target) {
    return sourceTransition(kind,id,target,null,null);
  }
  @Transactional
  public boolean sourceTransition(Kind kind, Long id, String target, String reason, String detail) {
    return sourceTransition(kind, id, target, reason, detail, true, null).purge();
  }

  @Transactional
  public void shelfDuringCreation(Kind kind, Long id) {
    sourceTransition(kind, id, "selling", null, null, false, null);
  }

  String recover(Long id, String expected, String target) {
    return sourceTransition(Kind.FINISHED, id, target, null, null, true, expected).destination();
  }

  private SupplyAvailability.Change sourceTransition(Kind kind, Long id, String target, String reason, String detail,
      boolean recordSourceLog, String expected) {
    requireSupplyChain();
    var row = lock(kind, id);
    var current = current(kind, id, row);
    String source = current.source();
    if (expected != null && !expected.equals(source)) {
      throw new OperationBlockedException("商品状态已变化，请刷新列表核对。");
    }
    if ("soldOut".equals(expected) && !current.available()) {
      throw new OperationBlockedException("所有规格库存均为 0，且均不允许超卖。商品仍在“已售完”。");
    }
    validateSourceTransition(kind, id, row, target, current, expected != null);
    boolean redirect = "warehouse".equals(target) && !current.available();
    String nextState = redirect ? "soldOut" : "offShelf".equals(target) ? "warehouse" : target;
    if("offShelf".equals(target) && (reason==null || reason.isBlank())) { throw new FieldValidationException("reason", "请选择下架原因"); }
    if(reason!=null && reason.length()>80 || detail!=null && detail.length()>500) { throw new IllegalArgumentException("下架说明超出长度限制"); }
    boolean publish="selling".equals(target);
    boolean recreate=publish && deleted(row);
    String blockReason = switch (target) {
      case "offShelf" -> "OFF_SHELF";
      case "recycle" -> "DELETE_TO_RECYCLE";
      case "purged" -> "PURGE";
      default -> null;
    };
    if ("warehouse".equals(target)) {
      jdbc.update("UPDATE "+kind.table+" SET source_status=? WHERE id=?",target,id);
    } else {
      jdbc.update("UPDATE "+kind.table+" SET source_status=?,source_block_reason=? WHERE id=?",nextState,blockReason,id);
    }
    if (kind != Kind.SLAB && (redirect || "soldOut".equals(source) || "recycle".equals(source))) {
      jdbc.update("UPDATE " + kind.table + " SET supply_sold_out=? WHERE id=?", redirect, id);
    }
    if("offShelf".equals(target)) {
      if(kind==Kind.SLAB) { jdbc.update("INSERT INTO slab_off_shelf_records (slab_id,business_client_code,standard_reason,detail_reason,off_shelved_at,off_shelved_by_name,off_shelved_by_account_id) VALUES (?,'supply-chain',?,?,NOW(),?,?)",id,reason,detail,identities.require().displayName(),identities.require().accountId()); }
    }
    if (publish && kind == Kind.FINISHED) {
      jdbc.update("UPDATE finished_products SET first_shelved=TRUE WHERE id=? AND first_shelved=FALSE", id);
    }
    if(recreate) {
      jdbc.update("UPDATE "+kind.table+" SET operations_deleted=FALSE, operations_received=TRUE, status='warehouse' WHERE id=?", id);
      if (kind == Kind.SLAB) {
        jdbc.update("DELETE FROM slab_off_shelf_records WHERE slab_id=? AND business_client_code='admin'", id);
      }
      reprice(kind,id);
    }
    String type=switch(target) { case "selling" -> "SHELF"; case "offShelf" -> "OFF_SHELF"; case "warehouse" -> kind == Kind.FINISHED ? "RESTORE" : "RESTORE_WAREHOUSE"; case "purged" -> "PURGE"; default -> "DELETE_TO_RECYCLE"; };
    String label=kind==Kind.FINISHED ? switch(target) { case "selling" -> "上架商品"; case "offShelf" -> "下架商品"; case "warehouse" -> "放回仓库"; case "purged" -> "彻底删除商品"; default -> "删除至回收站"; } : null;
    if (redirect) { label = "转入已售完"; }
    Map<String,Object> sourceChanges=new LinkedHashMap<>();
    if(reason!=null) { sourceChanges.put("下架原因",Map.of("before","","after",reason)); }
    if(detail!=null) { sourceChanges.put("详细说明",Map.of("before","","after",detail)); }
    if (recordSourceLog) { record(kind,row,"supply-chain",type,label,source,nextState,sourceChanges); }
    if (recreate) {
      boolean reentry = ProductUpstreamState.flag(row.get("operations_received"));
      sqlSession.clearCache();
      if (kind == Kind.FINISHED) {
        if (reentry) { arrivalLogs.recordReentry(id, source); }
        else { arrivalLogs.record(id, source); }
      } else {
        var changes = new LinkedHashMap<String, Object>(slabLogs.arrivalSnapshot(id));
        changes.put("来源状态", Map.of("before", source, "after", nextState));
        record(kind, row, "admin", reentry ? "REENTRY" : "SOURCE_SHELF",
            ProductUpstreamState.receiptSummary(reentry), null, "warehouse", changes);
      }
    }
    sqlSession.clearCache();
    return new SupplyAvailability.Change(nextState, "purged".equals(target) && deleted(row));
  }

  private void validateSourceReady(Kind kind,Long id,Map<String,Object> row) {
    if(kind == Kind.SLAB && (!(row.get("stock") instanceof Number stock) || stock.intValue()<=0)) { throw new OperationBlockedException("请完善库存后再上架"); }
    List<String> required=kind==Kind.SLAB ? List.of("supplier_id","variety_id","origin_id","texture_id","color_id","grade_id","length_mm","width_mm","thickness_mm","main_image_media_id","scan_image_media_id","design_image_media_id") : List.of("supplier_id","category_id","name","detail","main_image_media_id","video_media_id");
    if(required.stream().anyMatch(key -> row.get(key)==null || row.get(key).toString().isBlank())) { throw new OperationBlockedException("请完善商品信息后再上架"); }
    var variants=kind==Kind.SLAB?List.of(row):jdbc.queryForList("SELECT cost_price FROM finished_product_variants WHERE finished_product_id=? AND spec_deleted=FALSE",id);
    if(variants.isEmpty() || variants.stream().anyMatch(v -> !(v.get("cost_price") instanceof BigDecimal cost) || cost.signum()<0)) { throw new OperationBlockedException("请完善成本价后再上架"); }
  }
  @Transactional
  public boolean purgeOperations(Kind kind, Long id) {
    if (isSupplyChain()) { throw new AccessDeniedException("此操作属于运营管理平台"); }
    var row=lock(kind,id);
    if (deleted(row)) { throw new IllegalArgumentException("运营商品已被彻底删除"); }
    if (!"recycle".equals(row.get("status")) || soldOut(kind, row)) {
      throw new OperationBlockedException("只有本端回收站中的商品可以彻底删除");
    }
    record(kind, row, "admin", "PURGE", kind == Kind.FINISHED ? "彻底删除运营商品" : null,
        "recycle", "purged", Map.of());
    if (kind == Kind.FINISHED) {
      jdbc.update("DELETE FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND store_id=0 AND task_state='removed'","finished",id);
    }
    // Retained stores still price their own SKUs against these tier and guide prices.
    jdbc.update("UPDATE "+kind.table+" SET operations_deleted=TRUE, operations_received=TRUE WHERE id=?", id);
    sqlSession.clearCache();
    return true;
  }

  private boolean soldOut(Kind kind, Map<String,Object> row) {
    return row.get(kind == Kind.SLAB ? "stock" : "total_stock") instanceof Number stock && stock.intValue() == 0;
  }

  private List<Map<String,Object>> priceSnapshot(Kind kind,Long id) {
    var result=new ArrayList<>(jdbc.queryForList("SELECT * FROM "+kind.prices+" WHERE "+kind.priceKey+"=? ORDER BY id",id));
    if(kind==Kind.FINISHED) { result.addAll(jdbc.queryForList("SELECT * FROM finished_product_guide_prices WHERE finished_product_id=? ORDER BY id",id)); }
    else { result.addAll(jdbc.queryForList("SELECT cost_price,guide_price,guide_price_coefficient FROM slab_inventory WHERE id=?",id)); }
    return result;
  }
  /** Recompute with current configured coefficients, including prices previously set manually. */
  @Transactional
  public void reprice(Kind kind, Long id) {
    reprice(kind,id,null);
  }

  @Transactional
  public void reprice(Kind kind, Long id, java.util.Set<Long> changedSkus) {
    var row=lock(kind,id);
    if(deleted(row)) { return; }
    var before=priceSnapshot(kind,id);
    var guideRows=jdbc.queryForList("SELECT price_coefficient FROM "+kind.config+"_guide_price_settings WHERE id=1");
    BigDecimal guide=guideRows.isEmpty() ? null : (BigDecimal)guideRows.getFirst().get("price_coefficient");
    var levels=jdbc.queryForList("SELECT l.id,l.name,c.id AS configuration_id,c.price_coefficient FROM store_levels l LEFT JOIN "+kind.config+"_markup_configurations c ON c.store_level_id=l.id AND c.legacy_seeded=FALSE AND c.price_coefficient>=0 ORDER BY l.sort_order,l.id");
    var variants=kind==Kind.FINISHED ? jdbc.queryForList("SELECT id AS sku_id,variant_label,cost_price FROM finished_product_variants WHERE finished_product_id=? AND spec_deleted=FALSE ORDER BY sku_order,id",id):List.of(row);
    if (changedSkus != null) {
      variants = variants.stream().filter(v -> changedSkus.contains((Long)v.get("sku_id"))).toList();
    } else if (variants.isEmpty()) {
      throw new IllegalArgumentException("请完善商品规格与成本价");
    }
    for (var variant : variants) {
      var args = kind == Kind.FINISHED ? new Object[]{id, variant.get("sku_id")} : new Object[]{id};
      String skuFilter = kind == Kind.FINISHED ? " AND sku_id=?" : "";
      jdbc.update("DELETE FROM "+kind.prices+" WHERE "+kind.priceKey+"=?" + skuFilter
          + " AND store_level_id IN (SELECT l.id FROM store_levels l)",args);
      if (kind == Kind.FINISHED) {
        jdbc.update("DELETE FROM finished_product_guide_prices WHERE finished_product_id=? AND sku_id=?",args);
      }
      BigDecimal cost=(BigDecimal)variant.get("cost_price");
      if(cost==null || cost.signum()<0) { throw new IllegalArgumentException("请完善商品成本价"); }
      if(kind==Kind.FINISHED) {
        var previousGuide = before.stream().filter(value -> !value.containsKey("store_level_id")
            && java.util.Objects.equals(value.get("sku_id"), variant.get("sku_id"))).findFirst().orElse(Map.of());
        BigDecimal guideCoefficient = guide != null ? guide : (BigDecimal) previousGuide.get("price_coefficient");
        if (guideCoefficient != null) {
          jdbc.update("INSERT INTO finished_product_guide_prices (finished_product_id,sku_id,variant_label,price_coefficient,cost_price,price,price_source) VALUES (?,?,?,?,?,?,?)",id,variant.get("sku_id"),variant.get("variant_label"),guideCoefficient,cost,amount(cost,guideCoefficient),guide != null ? "auto" : "manual");
        }
      }
      for(var level:levels) {
        boolean configured = level.get("price_coefficient") != null;
        var previous = before.stream()
            .filter(value -> java.util.Objects.equals(value.get("store_level_id"), level.get("id")))
            .filter(value -> kind != Kind.FINISHED || java.util.Objects.equals(value.get("sku_id"), variant.get("sku_id")))
            .findFirst().orElse(Map.of());
        BigDecimal coefficient = (BigDecimal)(configured ? level.get("price_coefficient") : previous.get("price_coefficient"));
        // Missing configuration leaves this tier for manual entry in operations.
        if (coefficient == null) { continue; }
        var price=new LinkedHashMap<String,Object>();
        price.put(kind.priceKey,id); price.put("store_level_id",level.get("id")); price.put("store_level_name",level.get("name"));
        price.put("price_coefficient",coefficient); price.put("cost_price",cost);
        price.put("price",amount(cost,coefficient));
        price.put("price_source",configured ? "auto" : "manual"); price.put("source_configuration_id",configured ? level.get("configuration_id") : null);
        if(kind==Kind.FINISHED) { price.put("store_level_name",level.get("name")); price.put("sku_id",variant.get("sku_id")); price.put("variant_label",variant.get("variant_label")); }
        new SimpleJdbcInsert(jdbc).withTableName(kind.prices).usingColumns(price.keySet().toArray(String[]::new)).execute(price);
      }
    }
    BigDecimal cost=variants.isEmpty() ? null : (BigDecimal)variants.getFirst().get("cost_price");
    if (kind == Kind.FINISHED) {
      var savedGuide = jdbc.queryForList("SELECT g.price FROM finished_product_guide_prices g JOIN finished_product_variants v ON v.id=g.sku_id WHERE g.finished_product_id=? ORDER BY v.sku_order,v.id LIMIT 1", BigDecimal.class, id);
      jdbc.update("UPDATE finished_products SET guide_price=? WHERE id=?", savedGuide.isEmpty() ? null : savedGuide.getFirst(), id);
    } else {
      BigDecimal coefficient = guide != null ? guide : (BigDecimal) row.get("guide_price_coefficient");
      jdbc.update("UPDATE slab_inventory SET guide_price=?, guide_price_coefficient=?, guide_price_source=? WHERE id=?",
          coefficient == null ? null : amount(cost, coefficient), coefficient, guide != null ? "auto" : "manual", id);
    }
    sqlSession.clearCache();
  }
  private BigDecimal amount(BigDecimal cost,BigDecimal coefficient) { return cost.multiply(coefficient).setScale(2,RoundingMode.HALF_UP); }
  private void record(Kind kind,Map<String,Object> row,String business,String type,String summary,String before,String after,Map<String,?> changes) {
    var actor=identities.require(); var log=new LinkedHashMap<String,Object>();
    log.put(kind.logKey,row.get("id")); log.put(kind.logName,row.get("name")); log.put(kind.logCode,row.get(kind.code)==null?"":row.get(kind.code));
    log.put("publisher_type",row.get("publisher_type")); log.put("product_created_by_account_id",row.get("created_by_account_id"));
    log.put("business_client_code",business);log.put("operator_client_code",actor.clientCode());log.put("operator_identity_id",actor.identityId());
    log.put("operator_name",actor.displayName());log.put("operator_account_id",actor.accountId());
    for (var entry : Map.of("下架原因","standard_reason","详细说明","detail_reason").entrySet()) {
      if (changes.get(entry.getKey()) instanceof Map<?,?> change) { log.put(entry.getValue(),change.get("after")); }
    }
    log.put("operation_type",type);
    log.put("operation_summary",summary != null ? summary : SlabOperationLogService.operationSummary(type, before, changes));
    log.put("before_status",before);log.put("after_status",after);
    log.put("operation_source",business.equals(actor.clientCode())?"MANUAL":"SUPPLY_CHAIN");log.put("operated_at",java.time.LocalDateTime.now());
    try { log.put("change_details",json.writeValueAsString(changes)); } catch(JsonProcessingException error) { throw new IllegalStateException("日志序列化失败",error); }
    stateActivities.record(kind==Kind.FINISHED?"finished":"slab",business,((Number)row.get("id")).longValue(),before,after,actor.accountId(),actor.clientCode(),type,(String)log.get("standard_reason"),(String)log.get("detail_reason"));
    Number logId = new SimpleJdbcInsert(jdbc).withTableName(kind.logs).usingColumns(log.keySet().toArray(String[]::new)).usingGeneratedKeyColumns("id").executeAndReturnKey(log);
    if(kind==Kind.SLAB) { slabLogs.retainSnapshot(logId.longValue(), changes); }
  }
}

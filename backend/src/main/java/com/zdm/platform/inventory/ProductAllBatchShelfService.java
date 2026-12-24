package com.zdm.platform.inventory;

import com.zdm.platform.security.PermissionGuard;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** Shared supply-chain/store batch execution, with an independent transaction per product. */
@Service
public class ProductAllBatchShelfService {
  private final PermissionGuard guard;
  private final ProductLifecycleService lifecycle;
  private final AccessoryLifecycleService accessoryLifecycle;
  private final FinishedProductService finished;
  private final AccessoryProductService accessory;
  private final SlabInventoryService slabs;
  private final StoreFinishedProductService storeFinished;
  private final StoreAccessoryProductService storeAccessory;
  private final StoreFinishedSalePriceService finishedSalePrices;
  private final StoreAccessorySalePriceService accessorySalePrices;
  private final CityPartnerStoreScope scopes;
  private final JdbcTemplate jdbc;
  private final TransactionTemplate transaction;
  public ProductAllBatchShelfService(PermissionGuard guard, ProductLifecycleService lifecycle,
      AccessoryLifecycleService accessoryLifecycle, FinishedProductService finished,
      AccessoryProductService accessory, SlabInventoryService slabs,
      StoreFinishedProductService storeFinished, StoreAccessoryProductService storeAccessory,
      StoreFinishedSalePriceService finishedSalePrices, StoreAccessorySalePriceService accessorySalePrices,
      CityPartnerStoreScope scopes, JdbcTemplate jdbc, PlatformTransactionManager manager) {
    this.guard=guard; this.lifecycle=lifecycle; this.accessoryLifecycle=accessoryLifecycle;
    this.finished=finished; this.accessory=accessory; this.slabs=slabs;
    this.storeFinished=storeFinished; this.storeAccessory=storeAccessory; this.scopes=scopes; this.jdbc=jdbc;
    this.finishedSalePrices=finishedSalePrices; this.accessorySalePrices=accessorySalePrices;
    transaction=new TransactionTemplate(manager);
    transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }
  public OperationsBatchShelfService.Result shelf(String resource, List<Long> requested, java.util.Map<Long,String> editVersions) {
    return execute(resource, requested, false, editVersions);
  }
  public OperationsBatchShelfService.Result delete(String resource, List<Long> requested, java.util.Map<Long,String> editVersions) {
    return execute(resource, requested, true, editVersions);
  }
  public OperationsBatchShelfService.Result recover(String resource, List<Long> requested, String source, String target) {
    if (!"supply-chain".equals(guard.identity().clientCode())) {
      throw new AccessDeniedException("此操作属于供应链协同系统");
    }
    String prefix = switch (resource) {
      case "finished-products" -> "supply-chain.finished-stock-management";
      case "accessory-products" -> "supply-chain.accessory-management";
      default -> throw new IllegalArgumentException("商品模块不正确");
    };
    String action = switch (source + "/" + target) {
      case "soldOut/warehouse" -> "sold-out.restore";
      case "soldOut/selling" -> "sold-out.shelf";
      case "recycle/warehouse" -> "recycle.restore";
      default -> throw new IllegalArgumentException("商品操作不正确");
    };
    guard.requirePermission(prefix + "." + action);
    requireStateView(prefix, source);
    guard.requireDataPermission();
    var ids = new LinkedHashSet<>(requested);
    var failures = new ArrayList<OperationsBatchShelfService.Failure>();
    for (Long id : ids) {
      try {
        // The lifecycle locks the row, checks its owner and revalidates the source before changing it.
        String destination = transaction.execute(status -> "finished-products".equals(resource)
            ? lifecycle.recover(id, source, target) : accessoryLifecycle.recover(id, source, target));
        // This is a committed transfer, but it did not satisfy the requested warehouse action.
        if ("soldOut".equals(destination)) {
          failures.add(new OperationsBatchShelfService.Failure(id, "MOVED_TO_SOLD_OUT",
              "所有规格库存均为 0，且均不允许超卖。已移出回收站，转入“已售完”。"));
        }
      } catch (AccessDeniedException error) {
        failures.add(new OperationsBatchShelfService.Failure(id, "NOT_ACCESSIBLE", "商品不存在或无权操作"));
      } catch (com.zdm.platform.common.OperationBlockedException error) {
        failures.add(new OperationsBatchShelfService.Failure(id, "VALIDATION_FAILED", error.getMessage()));
      } catch (IllegalArgumentException error) {
        boolean missing = "商品不存在或已被彻底删除".equals(error.getMessage());
        failures.add(new OperationsBatchShelfService.Failure(id, missing ? "NOT_ACCESSIBLE" : "VALIDATION_FAILED",
            missing ? "商品不存在或无权操作" : "商品校验未通过，请刷新后重试。"));
      } catch (RuntimeException error) {
        failures.add(new OperationsBatchShelfService.Failure(id, "EXECUTION_FAILED",
            "系统异常，操作失败。请刷新列表核实后重试。"));
      }
    }
    return new OperationsBatchShelfService.Result(ids.size(), ids.size() - failures.size(), failures.size(), failures);
  }

  private OperationsBatchShelfService.Result execute(String resource, List<Long> requested, boolean deleting, java.util.Map<Long,String> editVersions) {
    boolean store=resource.startsWith("store-");
    String kind=switch(resource) {
      case "finished-products", "store-finished-products" -> "finished-stock-management";
      case "accessory-products", "store-accessory-products" -> "accessory-management";
      case "slabs" -> "slab-management";
      default -> throw new IllegalArgumentException("商品模块不正确");
    };
    if (store) { scopes.require(); }
    else if (!("supply-chain".equals(guard.identity().clientCode()) || deleting && "admin".equals(guard.identity().clientCode()))) { throw new AccessDeniedException("此操作属于供应链协同系统"); }
    String prefix=(store?"store.":guard.identity().clientCode()+".")+kind;
    if (deleting) { guard.requireAnyPermission(prefix + ".warehouse.delete", prefix + ".selling.delete"); }
    else { guard.requirePermission(prefix + ".warehouse.shelf"); }
    guard.requireDataPermission();
    if(requested==null || requested.isEmpty() || requested.stream().anyMatch(id -> id==null || id<=0)) { throw new IllegalArgumentException("请选择商品"); }
    var ids=new LinkedHashSet<>(requested);
    var failures=new ArrayList<OperationsBatchShelfService.Failure>();
    for(Long id:ids) {
      try {
        transaction.executeWithoutResult(status -> {
          if(store) { shelfStore(resource,prefix,id,deleting,StoreProductEditVersion.forProduct(editVersions,id)); }
          else { shelfSource(resource,prefix,id,deleting); }
        });
      } catch(AccessDeniedException error) {
        failures.add(new OperationsBatchShelfService.Failure(id,"NOT_ACCESSIBLE","商品不存在或无权操作"));
      } catch(IllegalArgumentException error) {
        String reason=error.getMessage();
        if(List.of("商品不存在或已被彻底删除","本门店商品不存在或不可访问").contains(reason==null?"":reason)) {
          failures.add(new OperationsBatchShelfService.Failure(id,"NOT_ACCESSIBLE","商品不存在或无权操作"));
        } else { failures.add(new OperationsBatchShelfService.Failure(id,"VALIDATION_FAILED",reason==null || reason.isBlank()?(deleting ? "商品不满足删除条件" : "商品不满足上架条件"):reason)); }
      } catch(RuntimeException error) {
        failures.add(new OperationsBatchShelfService.Failure(id,"EXECUTION_FAILED",deleting ? "删除失败，请稍后重试" : "上架失败，请稍后重试"));
      }
    }
    return new OperationsBatchShelfService.Result(ids.size(),ids.size()-failures.size(),failures.size(),failures);
  }
  private void shelfSource(String resource,String prefix,Long id,boolean deleting) {
    boolean supply = "supply-chain".equals(guard.identity().clientCode());
    String state;
    switch(resource) {
      case "finished-products" -> {
        lifecycle.lock(ProductLifecycleService.Kind.FINISHED,id);
        FinishedProduct product=finished.getById(id); guard.requireData(product); state=product.effectiveState(supply);
      }
      case "accessory-products" -> {
        accessoryLifecycle.lock(AccessoryLifecycleService.Kind.ACCESSORY,id);
        AccessoryProduct product=accessory.getById(id); guard.requireData(product); state=product.effectiveState(supply);
      }
      case "slabs" -> {
        lifecycle.lock(ProductLifecycleService.Kind.SLAB,id);
        SlabInventory product=slabs.getById(id); guard.requireData(product); state=product.effectiveState(supply);
      }
      default -> throw new IllegalArgumentException("商品模块不正确");
    }
    requireStateView(prefix,state); requireAction(prefix,state,deleting);
    switch(resource) {
      case "finished-products" -> {
        if (supply) { finished.sourceTransition(id, deleting ? "recycle" : "selling", null, null); }
        else { FinishedProduct request = new FinishedProduct(); request.setStatus(deleting ? "recycle" : "selling"); finished.updateOperationWithDetails(id, request, false); }
      }
      case "accessory-products" -> {
        if (supply) { accessory.sourceTransition(id, deleting ? "recycle" : "selling", null, null); }
        else { AccessoryProduct request = new AccessoryProduct(); request.setStatus(deleting ? "recycle" : "selling"); accessory.updateOperationWithDetails(id, request, false); }
      }
      case "slabs" -> { if (deleting) { slabs.deleteFromManagement(id,null,null); } else { slabs.updateStatuses(List.of(id),"selling",null,null); } }
      default -> throw new IllegalArgumentException("商品模块不正确");
    }
  }
  private void shelfStore(String resource,String prefix,Long id,boolean deleting,String version) {
    var store=scopes.require();
    boolean isAccessory="store-accessory-products".equals(resource);
    String kind=isAccessory?"accessory":"finished";
    // Match single-item shelving: source, category rules, then listing. Deletion does not lock pricing.
    var sourceIds=jdbc.queryForList("SELECT "+kind+"_product_id FROM store_"+kind+"_products WHERE "+kind+"_product_id=? AND tenant_id=? AND store_id=?",Long.class,id,store.tenantId(),store.storeId());
    if(sourceIds.isEmpty()) { throw new AccessDeniedException("商品不存在或无权操作"); }
    var stocks=jdbc.queryForList("SELECT total_stock FROM "+kind+"_products WHERE id=? FOR UPDATE",Integer.class,sourceIds.getFirst());
    if (!deleting) {
      if (isAccessory) { accessorySalePrices.lockCategories(store.storeId()); }
      else { finishedSalePrices.lockCategories(store.storeId()); }
    }
    var states=jdbc.queryForList("SELECT status FROM store_"+kind+"_products WHERE "+kind+"_product_id=? AND tenant_id=? AND store_id=? FOR UPDATE",String.class,id,store.tenantId(),store.storeId());
    if(states.isEmpty() || stocks.isEmpty()) { throw new AccessDeniedException("商品不存在或无权操作"); }
    String state=states.getFirst();
    if(stocks.getFirst()!=null && stocks.getFirst()==0) { state="soldOut"; }
    requireStateView(prefix,state); requireAction(prefix,state,deleting);
    if(isAccessory) { storeAccessory.changeStatus(id,deleting ? "recycle" : "selling",null,null,version); }
    else { storeFinished.changeStatus(id,deleting ? "recycle" : "selling",null,null,version); }
  }
  private void requireStateView(String prefix,String state) {
    guard.requireAnyPermission(prefix+".view",prefix+"."+("soldOut".equals(state)?"sold-out":state)+".view");
  }
  private void requireAction(String prefix, String state, boolean deleting) {
    if (!deleting) { guard.requirePermission(prefix + ".warehouse.shelf"); requireWarehouse(state); return; }
    if (!List.of("warehouse", "selling").contains(state)) {
      throw new IllegalArgumentException("recycle".equals(state) ? "商品已在回收站，不能重复删除" : "商品当前状态不允许删除");
    }
    guard.requirePermission(prefix + "." + state + ".delete");
  }
  private void requireWarehouse(String state) {
    if("selling".equals(state)) { throw new IllegalArgumentException("已处于上架状态，不能重复上架"); }
    if(!"warehouse".equals(state)) { throw new IllegalArgumentException("商品当前不在仓库中，不能上架"); }
  }
}

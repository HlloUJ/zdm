package com.zdm.platform.inventory;

import com.zdm.platform.security.PermissionGuard;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class OperationsBatchShelfService {
  public record Failure(Long id, String code, String reason) {}
  public record Result(int total, int successCount, int failureCount, List<Failure> failures) {
    public Result { failures = List.copyOf(failures); }
  }
  private final PermissionGuard guard;
  private final ProductLifecycleService lifecycle;
  private final AccessoryLifecycleService accessoryLifecycle;
  private final FinishedProductService finished;
  private final AccessoryProductService accessory;
  private final SlabInventoryService slabs;
  private final TransactionTemplate transaction;

  public OperationsBatchShelfService(PermissionGuard guard, ProductLifecycleService lifecycle,
      AccessoryLifecycleService accessoryLifecycle, FinishedProductService finished,
      AccessoryProductService accessory, SlabInventoryService slabs, PlatformTransactionManager manager) {
    this.guard = guard; this.lifecycle = lifecycle; this.accessoryLifecycle = accessoryLifecycle;
    this.finished = finished; this.accessory = accessory; this.slabs = slabs;
    transaction = new TransactionTemplate(manager);
    transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  public Result shelf(String resource, List<Long> requested) {
    throw new AccessDeniedException("此操作属于供应链协同系统");
  }

  public Result withdraw(String resource, List<Long> requested, String reason, String detail) {
    if (!"admin".equals(guard.identity().clientCode())) throw new AccessDeniedException("此操作属于运营管理平台");
    String module = switch (resource) {
      case "finished-products" -> "finished-stock-management";
      case "accessory-products" -> "accessory-management";
      case "slabs" -> "slab-management";
      default -> throw new IllegalArgumentException("商品模块不正确");
    };
    String prefix = "admin." + module + ".selling.";
    guard.requirePermission(prefix + "view");
    guard.requirePermission(prefix + "batch-off-shelf");
    guard.requireDataPermission();
    if (requested == null || requested.isEmpty() || requested.stream().anyMatch(id -> id == null || id <= 0)) {
      throw new IllegalArgumentException("请选择商品");
    }
    var ids = new LinkedHashSet<>(requested);
    var failures = new ArrayList<Failure>();
    for (Long id : ids) {
      try {
        transaction.executeWithoutResult(tx -> {
          switch (resource) {
            case "finished-products" -> lifecycle.sourceTransition(ProductLifecycleService.Kind.FINISHED, id, "offShelf", reason, detail);
            case "accessory-products" -> accessoryLifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY, id, "offShelf", reason, detail);
            case "slabs" -> lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, id, "offShelf", reason, detail);
            default -> throw new IllegalArgumentException("商品模块不正确");
          }
        });
      } catch (AccessDeniedException error) {
        failures.add(new Failure(id, "NOT_ACCESSIBLE", "商品不存在或无权操作"));
      } catch (IllegalArgumentException error) {
        failures.add(new Failure(id, "VALIDATION_FAILED", error.getMessage()));
      } catch (RuntimeException error) {
        failures.add(new Failure(id, "FAILED", "下架失败，请刷新后重试"));
      }
    }
    return new Result(ids.size(), ids.size()-failures.size(), failures.size(), List.copyOf(failures));
  }
}

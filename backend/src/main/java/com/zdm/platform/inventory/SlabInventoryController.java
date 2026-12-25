package com.zdm.platform.inventory;

import com.zdm.platform.common.AdminCrudController;
import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.media.MediaStorageService;
import com.zdm.platform.media.MediaUploadResponse;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.common.OperationBlockedException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import org.springframework.security.access.AccessDeniedException;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/admin/slabs")
public class SlabInventoryController extends AdminCrudController<SlabInventory> {
  private static final String PERMISSION_PREFIX = "admin.slab-management";
  private final SlabInventoryService service;
  private final PermissionGuard permissionGuard;
  private final MediaAssetService mediaAssetService;
  private final SlabOperationLogService operationLogService;

  public SlabInventoryController(
      SlabInventoryService service,
      PermissionGuard permissionGuard,
      MediaAssetService mediaAssetService,
      SlabOperationLogService operationLogService) {
    super(service, permissionGuard, PERMISSION_PREFIX);
    this.service = service;
    this.permissionGuard = permissionGuard;
    this.mediaAssetService = mediaAssetService;
    this.operationLogService = operationLogService;
  }

  @PostMapping("/images")
  public ApiResponse<MediaUploadResponse> uploadImage(@RequestParam("file") MultipartFile file) {
    requireSupply();
    permissionGuard.requireAnyPermission(
        prefix() + ".create",
        prefix() + ".edit",
        prefix() + ".publish",
        permission("warehouse", "edit"),
        permission("selling", "edit"));
    return ApiResponse.ok(mediaAssetService.upload(file, MediaStorageService.defaultImageSizeLimit()));
  }

  @DeleteMapping("/images")
  public ApiResponse<Boolean> deleteUnreferencedImage(@RequestParam Long mediaId) {
    requireSupply();
    permissionGuard.requireAnyPermission(
        prefix() + ".create",
        prefix() + ".edit",
        prefix() + ".delete",
        prefix() + ".publish",
        permission("warehouse", "edit"),
        permission("selling", "edit"));
    return ApiResponse.ok(service.cleanupTemporaryMedia(mediaId));
  }

  @GetMapping("/form-options")
  public ApiResponse<SlabPublishOptions> formOptions() {
    if (!CatalogPricingAccess.canRead(permissionGuard, PRICING)) permissionGuard.requireView(prefix());
    permissionGuard.requireDataPermission();
    return ApiResponse.ok(service.listPublishOptions());
  }

  @Override
  @GetMapping
  public ApiResponse<List<SlabInventory>> list() {
    permissionGuard.requireView(prefix());
    return ApiResponse.ok(permissionGuard.filterData(service.listWithPrices()).stream()
        .filter(item -> isSupplyChain() || "selling".equals(item.effectiveState(false)))
        .filter(item -> permissionGuard.hasPermission(prefix() + ".view")
            || permissionGuard.hasPermission(permission(statusScope(item.effectiveState(isSupplyChain())), "view")))
        .map(this::visiblePrices).toList());
  }

  @GetMapping("/{id}")
  public ApiResponse<SlabInventory> detail(@PathVariable Long id) {
    permissionGuard.requireView(prefix());
    String action = isSupplyChain() ? "edit" : "detail";
    if (isSupplyChain()) {
      permissionGuard.requireAnyPermission(permission("warehouse", action), permission("selling", action),
          permission("sold-out", "detail"), permission("recycle", "detail"));
    } else {
      permissionGuard.requirePermission(permission("selling", "detail"));
      permissionGuard.requireAnyPermission(prefix() + ".view", permission("selling", "view"));
    }
    permissionGuard.requireDataPermission();
    SlabInventory item = service.visibleDetail(id);
    if (item == null) { throw new IllegalArgumentException("大板不存在或不可访问"); }
    if (!isSupplyChain()) {
      if (!"selling".equals(item.effectiveState(false))) {
        throw new org.springframework.security.access.AccessDeniedException("无权访问当前商品");
      }
      return ApiResponse.ok(visiblePrices(item));
    }
    String scope = statusScope(item.effectiveState(true));
    permissionGuard.requireAnyPermission(prefix() + ".view", permission(scope, "view"));
    permissionGuard.requirePermission(permission(scope, List.of("warehouse", "selling").contains(scope) ? action : "detail"));
    return ApiResponse.ok(visiblePrices(item));
  }

  @GetMapping("/operation-logs")
  public ApiResponse<SlabOperationLogPage> listOperationLogs(
      @RequestParam(required = false) String keyword,
      @RequestParam(required = false) String operationType,
      @RequestParam(required = false) String operatorName,
      @RequestParam(required = false)
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate startDate,
      @RequestParam(required = false)
      @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate endDate,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "10") int pageSize) {
    permissionGuard.requirePermission(prefix() + ".operation-log.view");
    return ApiResponse.ok(operationLogService.listPage(
        keyword, operationType, operatorName, startDate, endDate, page, pageSize));
  }

  @Override
  @PostMapping
  public ApiResponse<SlabInventory> create(@Valid @RequestBody SlabInventory inventory) {
    if (!isSupplyChain()) { throw new org.springframework.security.access.AccessDeniedException("此操作属于供应链协同系统"); }
    permissionGuard.requirePermission(prefix() + ".publish");
    if (isSupplyChain() && "selling".equals(inventory.getStatus())) { permissionGuard.requirePermission(permission("warehouse", "shelf")); }
    return ApiResponse.ok(visiblePrices(service.createWithPrices(inventory)));
  }

  @Override
  @PutMapping("/{id}")
  public ApiResponse<SlabInventory> update(
      @PathVariable Long id, @Valid @RequestBody SlabInventory inventory) {
    requireSupply();
    SlabInventory existing = service.getById(id);
    if(existing==null) { throw new IllegalArgumentException("大板不存在"); }
    String scope = statusScope(existing.effectiveState(isSupplyChain()));
    if (!List.of("warehouse","selling").contains(scope)) { throw new IllegalArgumentException("当前状态不能编辑"); }
    permissionGuard.requirePermission(permission(scope,"edit"));
    if (isSupplyChain()) {
      String sourceStatus = existing.getSourceStatus();
      if (inventory.getStatus() != null && !Objects.equals(sourceStatus, inventory.getStatus())) {
        throw new org.springframework.security.access.AccessDeniedException("请在商品列表执行上架或下架");
      }
      inventory.setStatus(sourceStatus);
    }
    return ApiResponse.ok(visiblePrices(service.updateWithPrices(id, inventory)));
  }

  public record SourceCostRequest(BigDecimal costPrice) {}

  @PutMapping("/{id}/source-cost")
  public ApiResponse<SlabInventory> updateSourceCost(
      @PathVariable Long id, @RequestBody SourceCostRequest request) {
    if (!isSupplyChain()) {
      throw new org.springframework.security.access.AccessDeniedException("此操作属于供应链协同系统");
    }
    permissionGuard.requireDataPermission();
    SlabInventory existing = service.getById(id);
    if (existing == null || "purged".equals(existing.getSourceStatus())) {
      throw new IllegalArgumentException("大板不存在或已被删除");
    }
    permissionGuard.requireData(existing);
    String scope = statusScope(existing.effectiveState(true));
    permissionGuard.requirePermission(permission(scope, "edit"));
    if (!List.of("warehouse", "selling").contains(scope)) {
      throw new IllegalArgumentException("当前状态不能修改成本价");
    }
    return ApiResponse.ok(visiblePrices(service.updateSourceCost(id, request == null ? null : request.costPrice())));
  }

  public record ActionCheckRequest(List<Long> ids, String action) {
    public ActionCheckRequest {
      ids = ids == null ? null : java.util.Collections.unmodifiableList(new java.util.ArrayList<>(ids));
    }
  }

  @PostMapping("/action-check")
  public ApiResponse<Boolean> checkAction(@RequestBody ActionCheckRequest request) {
    if (!"offShelf".equals(request.action())) requireSupply();
    if ("clearRecycle".equals(request.action())) {
      permissionGuard.requirePermission(permission("recycle", "clear"));
      service.checkClearRecycle();
      return ApiResponse.ok(true);
    }
    if (request.ids() == null || request.ids().isEmpty() || request.ids().contains(null)) {
      throw new IllegalArgumentException("请选择大板");
    }
    String action = request.action();
    if (action == null || !List.of("shelf", "offShelf", "restore", "delete", "purge").contains(action)) {
      throw new IllegalArgumentException("不支持的操作");
    }
    for (Long id : request.ids().stream().distinct().toList()) {
      SlabInventory item = service.getById(id);
      if (item == null) { throw new IllegalArgumentException("大板不存在或已被删除"); }
      com.zdm.platform.security.DataScope.requireAccess(permissionGuard.identity(), item.getCreatedByAccountId());
      String state = item.effectiveState(isSupplyChain());
      switch (action) {
        case "shelf" -> requireStatusTransition(state, "selling");
        case "offShelf" -> requireStatusTransition(state, "offShelf");
        case "restore" -> requireStatusTransition(state, "warehouse");
        case "delete" -> requireDelete(statusScope(state));
        case "purge" -> permissionGuard.requireAnyPermission(prefix() + ".delete", permission("recycle", "purge"), permission("recycle", "batch-purge"), permission("recycle", "clear"));
        default -> throw new IllegalArgumentException("不支持的操作");
      }
    }
    service.checkAction(request.ids(), action);
    return ApiResponse.ok(true);
  }

  public record RecoveryRequest(@NotEmpty List<@NotNull @Positive Long> ids, boolean allowSoldOut) {}

  @PostMapping("/source-recovery")
  public ApiResponse<OperationsBatchShelfService.Result> recover(@Valid @RequestBody RecoveryRequest request) {
    if (!isSupplyChain()) { throw new AccessDeniedException("此操作属于供应链协同系统"); }
    permissionGuard.requireAnyPermission(prefix() + ".view", permission("recycle", "view"));
    requireStatusTransition("recycle", "warehouse");
    permissionGuard.requireDataPermission();
    var ids = new LinkedHashSet<>(request.ids());
    var failed = new ArrayList<OperationsBatchShelfService.Failure>();
    for (Long id : ids) {
      try {
        String destination = service.restoreFromRecycle(id, request.allowSoldOut());
        if ("soldOut".equals(destination)) {
          failed.add(new OperationsBatchShelfService.Failure(id, "MOVED_TO_SOLD_OUT",
              "库存为 0，已移出回收站，转入“已售完”。"));
        }
      } catch (OperationBlockedException error) {
        failed.add(new OperationsBatchShelfService.Failure(id, "VALIDATION_FAILED", error.getMessage()));
      } catch (AccessDeniedException | IllegalArgumentException error) {
        failed.add(new OperationsBatchShelfService.Failure(id, "NOT_ACCESSIBLE", "商品不存在或无权操作"));
      } catch (RuntimeException error) {
        failed.add(new OperationsBatchShelfService.Failure(id, "EXECUTION_FAILED", "系统异常，操作失败。请刷新列表核实后重试。"));
      }
    }
    return ApiResponse.ok(new OperationsBatchShelfService.Result(ids.size(), ids.size() - failed.size(), failed.size(), failed));
  }

  @PutMapping("/batch-status")
  public ApiResponse<Boolean> updateBatchStatus(@Valid @RequestBody SlabInventoryBatchStatusRequest request) {
    if (!isSupplyChain()) {
      if (!"admin".equals(permissionGuard.identity().clientCode()) || !"offShelf".equals(command(request)) || request.ids().size() != 1) {
        throw new AccessDeniedException("运营端仅允许执行下架");
      }
      permissionGuard.requirePermission(permission("selling", "view"));
      permissionGuard.requirePermission(permission("selling", "off-shelf"));
      permissionGuard.requireDataPermission();
    }
    service.listByIds(request.ids()).stream()
        .map(item -> item.effectiveState(isSupplyChain()))
        .filter(Objects::nonNull)
        .distinct()
        .forEach(status -> requireStatusTransition(status, command(request)));
    service.updateStatuses(request.ids(), command(request), request.reason(), request.detail());
    return ApiResponse.ok(true);
  }

  @Override
  @DeleteMapping("/{id}")
  public ApiResponse<Boolean> delete(@PathVariable Long id) {
    requireSupply();
    permissionGuard.requireAnyPermission(
        prefix() + ".delete",
        permission("recycle", "purge"),
        permission("recycle", "batch-purge"),
        permission("recycle", "clear"));
    SlabInventory inventory = service.getById(id);
    if (inventory == null || (!"recycle".equals(inventory.effectiveState(isSupplyChain())) || (!isSupplyChain() && Boolean.TRUE.equals(inventory.getOperationsDeleted())))) {
      throw new IllegalArgumentException("只有回收站中的大板可以彻底删除");
    }
    return ApiResponse.ok(service.purgeFromRecycle(id));
  }

  @DeleteMapping("/batch-purge")
  public ApiResponse<Boolean> batchPurge(@RequestBody List<Long> ids) {
    requireSupply();
    permissionGuard.requireAnyPermission(
        permission("recycle", "batch-purge"),
        permission("recycle", "clear"));
    return ApiResponse.ok(service.purgeFromRecycleBatch(ids));
  }

  @DeleteMapping("/clear-recycle")
  public ApiResponse<Integer> clearRecycle() {
    requireSupply();
    permissionGuard.requirePermission(permission("recycle", "clear"));
    return ApiResponse.ok(service.clearRecycle());
  }

  @PostMapping("/{id}/delete")
  public ApiResponse<Boolean> deleteFromManagement(
      @PathVariable Long id, @Valid @RequestBody(required = false) SlabDeleteRequest request) {
    requireSupply();
    SlabInventory inventory = service.getById(id);
    if (inventory == null) {
      throw new IllegalArgumentException("大板不存在或已被删除");
    }
    String scope = statusScope(inventory.effectiveState(isSupplyChain()));
    if (!"warehouse".equals(scope) && !"selling".equals(scope)) {
      throw new IllegalArgumentException("只有仓库中或已上架的大板可以删除");
    }
    requireDelete(scope);
    return ApiResponse.ok(service.deleteFromManagement(
        id, request == null ? null : request.reason(), request == null ? null : request.detail()));
  }

  private void requireDelete(String scope) {
    if ("selling".equals(scope)) { permissionGuard.requirePermission(permission(scope, "delete")); }
    else { permissionGuard.requireAnyPermission(prefix() + ".delete", permission(scope, "delete")); }
  }

  private void requireStatusTransition(String sourceStatus, String targetStatus) {
    if ("offShelf".equals(targetStatus) && !"selling".equals(sourceStatus)) { throw new IllegalArgumentException("只有已上架商品可以下架"); }
    if ("warehouse".equals(sourceStatus) && "selling".equals(targetStatus)) {
      requireEditOr(permission("warehouse", "shelf"), permission("warehouse", "batch-shelf"));
      return;
    }
    if ("selling".equals(sourceStatus) && "offShelf".equals(targetStatus)) {
      requireEditOr(permission("selling", "off-shelf"), permission("selling", "batch-off-shelf"));
      return;
    }
    if ("warehouse".equals(targetStatus) && "recycle".equals(sourceStatus)) {
      requireEditOr(permission("recycle", "restore"), permission("recycle", "batch-restore"));
      return;
    }
    permissionGuard.requirePermission(prefix() + ".edit");
  }

  private void requireEditOr(String... permissions) {
    String[] candidates = new String[permissions.length + 1];
    candidates[0] = prefix() + ".edit";
    System.arraycopy(permissions, 0, candidates, 1, permissions.length);
    permissionGuard.requireAnyPermission(candidates);
  }

  private String command(SlabInventoryBatchStatusRequest request) {
    if ("offShelf".equals(request.status())) { throw new IllegalArgumentException("已下架状态已取消"); }
    if (request.operation() == null) { return request.status(); }
    if (!"offShelf".equals(request.operation()) || !"warehouse".equals(request.status())) { throw new IllegalArgumentException("商品操作不正确"); }
    return "offShelf";
  }

  private String statusScope(String status) {
    return switch (status == null ? "" : status) {
      case "warehouse", "selling", "recycle" -> status;
      case "soldOut" -> "sold-out";
      default -> null;
    };
  }

  private static final String PRICING = "supply-chain.slab-pricing";

  @GetMapping("/pricing")
  public ApiResponse<List<SlabInventory>> prices() {
    CatalogPricingAccess.requireList(permissionGuard, PRICING);
    var products = permissionGuard.filterData(service.listWithPrices()).stream()
        .filter(item -> CatalogPricingAccess.visible(permissionGuard, PRICING, item)).toList();
    return ApiResponse.ok(products);
  }

  @GetMapping("/pricing/{id}")
  public ApiResponse<SlabInventory> priceDetail(@PathVariable Long id) {
    CatalogPricingAccess.requireList(permissionGuard, PRICING);
    var item = service.visibleDetail(id);
    if (!CatalogPricingAccess.visible(permissionGuard, PRICING, item)) {
      throw new org.springframework.security.access.AccessDeniedException("无权访问当前商品");
    }
    return ApiResponse.ok(item);
  }

  @PutMapping("/pricing/{id}")
  @org.springframework.transaction.annotation.Transactional
  public ApiResponse<SlabInventory> savePrice(@PathVariable Long id, @RequestBody SlabInventory payload) {
    CatalogPricingAccess.requireList(permissionGuard, PRICING);
    var item = service.lockPricing(id);
    CatalogPricingAccess.requireWrite(permissionGuard, PRICING, item, "price");
    return ApiResponse.ok(service.price(id, payload));
  }

  @PutMapping("/pricing/{id}/batch")
  @org.springframework.transaction.annotation.Transactional
  public ApiResponse<SlabInventory> batchPrice(@PathVariable Long id, @RequestBody SlabInventoryService.BatchPrice payload) {
    CatalogPricingAccess.requireList(permissionGuard, PRICING);
    var item = service.lockPricing(id);
    CatalogPricingAccess.requireWrite(permissionGuard, PRICING, item, "batch-price");
    return ApiResponse.ok(service.batchPrice(item, payload));
  }

  private void requireSupply() {
    if (!isSupplyChain()) throw new AccessDeniedException("此操作属于供应链协同系统");
  }

  private boolean isSupplyChain() { return "supply-chain".equals(permissionGuard.identity().clientCode()); }
  private SlabInventory visiblePrices(SlabInventory item) {
    if (isSupplyChain() && item != null) {
      item.setGuidePrice(null);
      item.setGuidePriceCoefficient(null);
      item.setGuidePriceSource(null);
      item.setMarkupPrices(List.of());
    }
    return item;
  }
  private String prefix() { return (isSupplyChain()?"supply-chain.":"admin.")+"slab-management"; }
  private String permission(String scope, String action) {
    if (isSupplyChain() && "warehouse".equals(scope) && "batch-shelf".equals(action)) {
      return permissionGuard.hasPermission(prefix() + ".warehouse.batch-shelf")
          ? prefix() + ".warehouse.batch-shelf" : prefix() + ".batch-shelf";
    }
    return prefix() + "." + scope + "." + action;
  }
}

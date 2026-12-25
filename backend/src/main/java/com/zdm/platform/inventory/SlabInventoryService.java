package com.zdm.platform.inventory;

import com.zdm.platform.common.CatalogId;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;

import com.zdm.platform.account.CreatorAwareService;
import com.zdm.platform.media.MediaAsset;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.media.MediaCleanupService;
import com.zdm.platform.media.MediaReferenceService;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.CurrentIdentityProvider;
import java.io.Serializable;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SlabInventoryService extends CreatorAwareService<SlabInventoryMapper, SlabInventory> {
  @org.springframework.beans.factory.annotation.Autowired
  private org.springframework.jdbc.core.JdbcTemplate jdbc;
  private static final String PLATFORM_PUBLISHER = "平台发布";
  private static final String API_PUBLISHER = "接口获取";
  private static final Set<String> ALLOWED_STATUSES = Set.of(
      "warehouse", "selling", "soldOut", "recycle");

  private final ProductLifecycleService lifecycle;
  private final SlabInventoryReferenceService referenceCatalog;
  private final SlabPriceService priceService;
  private final SlabOffShelfRecordService offShelfRecordService;
  private final MediaAssetService mediaAssetService;
  private final MediaCleanupService mediaCleanupService;
  private final MediaReferenceService mediaReferenceService;
  private final SlabOperationLogService operationLogService;
  private final CurrentIdentityProvider identityProvider;

  public SlabInventoryService(
      SlabInventoryReferenceService referenceCatalog,
      SlabPriceService priceService,
      SlabOffShelfRecordService offShelfRecordService,
      MediaAssetService mediaAssetService,
      MediaCleanupService mediaCleanupService,
      MediaReferenceService mediaReferenceService,
      SlabOperationLogService operationLogService,
      CurrentIdentityProvider identityProvider, ProductLifecycleService lifecycle) {
    this.lifecycle = lifecycle;
    this.referenceCatalog = referenceCatalog;
    this.priceService = priceService;
    this.offShelfRecordService = offShelfRecordService;
    this.mediaAssetService = mediaAssetService;
    this.mediaCleanupService = mediaCleanupService;
    this.mediaReferenceService = mediaReferenceService;
    this.operationLogService = operationLogService;
    this.identityProvider = identityProvider;
  }

  SlabInventory lockPricing(Long id) {
    lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
    return visibleDetail(id);
  }

  public SlabInventory visibleDetail(Long id) {
    var identity = identityProvider.require();
    SlabInventory item = baseMapper.selectVisibleDetail(id, lifecycle.isSupplyChain(),
        com.zdm.platform.security.DataScope.isAll(identity), identity.accountId());
    if (item == null) { return null; }
    creatorNames.attach(item);
    attachPrices(item);
    CatalogPricing.attach(jdbc, "slab", List.of(item));
    item.setOffShelfRecords(offShelfRecordService.listBySlabIds(List.of(id)));
    if (!lifecycle.isSupplyChain()) {
      item.setSourceOffShelfRecords(offShelfRecordService.listSourceBySlabId(id));
    }
    return stateActivities.attach("slab","supply-chain",List.of(creatorNames.attach(item))).getFirst();
  }

  @org.springframework.beans.factory.annotation.Autowired
  private ProductStateActivityService stateActivities;

  public List<SlabInventory> listWithPrices() {
    var identity = identityProvider.require();
    List<SlabInventory> inventory = baseMapper.selectListWithDetails(lifecycle.isSupplyChain(),
        com.zdm.platform.security.DataScope.isAll(identity), identity.accountId());
    creatorNames.attachAll(inventory);
    CatalogPricing.attach(jdbc, "slab", inventory);
    Map<Long, List<SlabOffShelfRecord>> recordsBySlabId = offShelfRecordService
        .listBySlabIds(inventory.stream().map(SlabInventory::getId).toList())
        .stream()
        .collect(Collectors.groupingBy(SlabOffShelfRecord::getSlabId));
    Map<Long, List<SlabPrice>> pricesBySlabId = priceService
        .listPricesBySlabIds(inventory.stream().map(SlabInventory::getId).toList());
    inventory.forEach(item -> {
      attachMediaUrls(item);
      item.setMarkupPrices(pricesBySlabId.getOrDefault(item.getId(), List.of()));
      item.setOffShelfRecords(recordsBySlabId.getOrDefault(item.getId(), List.of()));
    });
    return stateActivities.attach("slab","supply-chain",creatorNames.attachAll(inventory));
  }

  @Transactional
  public SlabInventory createWithPrices(SlabInventory inventory) {
    lifecycle.requireSupplyChain();
    if ("offShelf".equals(inventory.getStatus())) { throw new IllegalArgumentException("已下架状态已取消"); }
    if (inventory.getStock() != null && inventory.getStock() != 1) {
      throw new FieldValidationException("stock", "大板初始库存必须为 1");
    }
    inventory.setStock(1);
    requireBlockNo(inventory);
    boolean publishNow="selling".equals(inventory.getStatus()) && !API_PUBLISHER.equals(inventory.getPublisherType());
    inventory.setStatus("warehouse");
    inventory.setSourceStatus("warehouse");
    inventory.setOperationsDeleted(false);
    inventory.setGuidePrice(null);
    inventory.setGuidePriceCoefficient(null);
    inventory.setGuidePriceSource("manual");
    if(inventory.getCostPrice()!=null) { requireCost(inventory.getCostPrice()); }
    inventory.setSerialNo(normalizeOptionalText(inventory.getSerialNo()));
    validateReferences(inventory);
    if (!lifecycle.isSupplyChain()) { validateGuidePrice(inventory, null); }
    applyCreationMetadata(inventory);
    CatalogId.SLAB.insert(id -> {
      inventory.setId(id);
      save(inventory);
    });
    if (inventory.getCostPrice() != null) lifecycle.reprice(ProductLifecycleService.Kind.SLAB, inventory.getId());
    if(publishNow) { lifecycle.shelfDuringCreation(ProductLifecycleService.Kind.SLAB,inventory.getId()); }
    syncMediaReferences(inventory);
    SlabInventory created = attachPrices(getById(inventory.getId()));
    operationLogService.record(
        created,
        "CREATE",
        null,
        created.getSourceStatus(),
        null,
        null,
        API_PUBLISHER.equals(created.getPublisherType()) ? "EXTERNAL_API" : "MANUAL",
        creationDetails(created));
    if (created.getPricingStatus() == null) CatalogPricing.attach(jdbc, "slab", List.of(created));
    return stateActivities.attach("slab","supply-chain",List.of(created)).getFirst();
  }

  @Transactional
  public SlabInventory updateWithPrices(Long id, SlabInventory inventory) {
    lifecycle.lock(ProductLifecycleService.Kind.SLAB,id);
    SlabInventory existing = getById(id);
    if (existing == null) {
      return null;
    }
    if (inventory.getStock() != null && !Objects.equals(inventory.getStock(), existing.getStock())) {
      throw new FieldValidationException("stock", "大板库存不能通过编辑商品修改");
    }
    lifecycle.requireSupplyChain();
    if ("soldOut".equals(existing.effectiveState(true))) { throw new OperationBlockedException("已售完的大板不能编辑"); }
    if (!List.of("warehouse","selling").contains(existing.getSourceStatus())) { throw new IllegalArgumentException("只有供应链仓库中或已上架的大板可以编辑"); }
    if (!Objects.equals(inventory.getStatus(), existing.getSourceStatus())) {
      throw new OperationBlockedException("商品状态已变化，请刷新后重试");
    }
    if(inventory.getCostPrice()!=null) { requireCost(inventory.getCostPrice()); }
    boolean costChanged = existing.getCostPrice() == null ? inventory.getCostPrice() != null : inventory.getCostPrice() == null || existing.getCostPrice().compareTo(inventory.getCostPrice()) != 0;
    inventory.setSourceStatus(existing.getSourceStatus());
    inventory.setOperationsDeleted(existing.getOperationsDeleted());
    inventory.setGuidePrice(existing.getGuidePrice());
    inventory.setGuidePriceCoefficient(existing.getGuidePriceCoefficient());
    inventory.setGuidePriceSource(existing.getGuidePriceSource());
    inventory.setSerialNo(normalizeOptionalText(inventory.getSerialNo()));
    inventory.setStock(existing.getStock());
    requireBlockNo(inventory);
    List<SlabPrice> existingPrices = priceService.listPrices(id);
    validateReferencesForUpdate(existing, inventory);
    if (!lifecycle.isSupplyChain()) { validateGuidePrice(inventory, null); }
    inventory.setId(id);
    inventory.setCreatedByAccountId(existing.getCreatedByAccountId());
    inventory.setCreatedAt(existing.getCreatedAt());
    inventory.setPublisherType(existing.getPublisherType());
    inventory.setSourceStatus(existing.getSourceStatus());
    inventory.setStatus(existing.getStatus());
    updateById(inventory);
    if (costChanged) { lifecycle.reprice(ProductLifecycleService.Kind.SLAB,id); }
    syncMediaReferences(inventory, existing);
    SlabInventory updated = attachPrices(getById(id));
    Map<String, Object> changes = collectChanges(existing, existingPrices, updated);
    if (!changes.isEmpty()) {
      operationLogService.record(
          updated,
          "UPDATE",
          existing.getSourceStatus(),
          updated.getSourceStatus(),
          null,
          null,
          "MANUAL",
          changes);
    }
    if (updated.getPricingStatus() == null) CatalogPricing.attach(jdbc, "slab", List.of(updated));
    return stateActivities.attach("slab","supply-chain",List.of(updated)).getFirst();
  }

  @Transactional
  public SlabInventory updateSourceCost(Long id, BigDecimal costPrice) {
    lifecycle.requireSupplyChain();
    lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
    SlabInventory current = getById(id);
    if (current == null) {
      throw new IllegalArgumentException("当前状态不能修改成本价");
    }
    SlabInventory existing = attachPrices(current);
    if (!List.of("warehouse", "selling").contains(existing.effectiveState(true))) {
      throw new IllegalArgumentException("当前状态不能修改成本价");
    }
    if (costPrice == null || costPrice.signum() < 0 || costPrice.stripTrailingZeros().scale() > 2) {
      throw new IllegalArgumentException("请完善成本价");
    }
    if (existing.getCostPrice() != null && existing.getCostPrice().compareTo(costPrice) == 0) {
      return existing;
    }
    List<SlabPrice> beforePrices = priceService.listPrices(id);
    lambdaUpdate().eq(SlabInventory::getId, id).set(SlabInventory::getCostPrice, costPrice).update();
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB, id);
    SlabInventory updated = attachPrices(getById(id));
    Map<String, Object> changes = collectChanges(existing, beforePrices, updated);
    if (!changes.isEmpty()) {
      operationLogService.record(updated, "UPDATE", existing.getSourceStatus(), updated.getSourceStatus(),
          null, null, "MANUAL", changes);
    }
    if (updated.getPricingStatus() == null) CatalogPricing.attach(jdbc, "slab", List.of(updated));
    return stateActivities.attach("slab","supply-chain",List.of(updated)).getFirst();
  }

  public boolean cleanupTemporaryMedia(Long mediaId) {
    mediaAssetService.requireAvailable(mediaId);
    mediaCleanupService.enqueueAfterCommit(List.of(mediaId), "取消未保存的大板媒体");
    return true;
  }

  @Override
  @Transactional
  public boolean removeById(Serializable id) {
    Long productId = Long.valueOf(id.toString());
    lifecycle.requireSupplyChain();
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, productId, "purged");
    return true;
  }

  private void requireBlockNo(SlabInventory inventory) {
    String blockNo = normalizeOptionalText(inventory.getBlockNo());
    if (blockNo == null || blockNo.isBlank()) { throw new FieldValidationException("blockNo", "请输入荒料编号"); }
    if (blockNo.length() > 100) { throw new FieldValidationException("blockNo", "荒料编号不能超过100个字符"); }
    inventory.setBlockNo(blockNo);
  }

  private void requireCost(BigDecimal cost) {
    if(cost == null || cost.signum()<0) { throw new IllegalArgumentException("请完善成本价"); }
  }
  @Transactional
  public SlabInventory price(Long id, SlabInventory requested) {
    lifecycle.requireSupplyChain();
    // Normalize a guide-only request before checking the submitted costs.
    if (requested.getMarkupPrices() == null) requested.setMarkupPrices(List.of());
    List<SlabPrice> levels = requested.getMarkupPrices();
    boolean hasGuide = requested.getGuidePrice() != null || requested.getGuidePriceCoefficient() != null
        || requested.getGuidePriceSource() != null;
    if (!hasGuide && levels.isEmpty()) throw new IllegalArgumentException("请至少填写一项价格或系数");
    lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
    SlabInventory existing = getById(id);
    if (existing == null || existing.getCostPrice() == null) throw new IllegalArgumentException("请完善成本价后再定价");
    if (!List.of("warehouse","selling").contains(existing.effectiveState(false))) { throw new IllegalArgumentException("当前状态不能编辑价格"); }
    if(requested.getCostPrice()==null || existing.getCostPrice().compareTo(requested.getCostPrice())!=0
        || requested.getMarkupPrices()==null || requested.getMarkupPrices().stream().anyMatch(p -> p.getCostPrice()==null || existing.getCostPrice().compareTo(p.getCostPrice())!=0)) {
      throw new org.springframework.security.access.AccessDeniedException("定价时不能修改商品成本价");
    }
    SlabInventory updated = new SlabInventory();
    org.springframework.beans.BeanUtils.copyProperties(existing,updated);
    updated.setGuidePrice(requested.getGuidePrice());
    updated.setGuidePriceCoefficient(requested.getGuidePriceCoefficient());
    boolean costChanged = existing.getCostPrice() == null || existing.getCostPrice().compareTo(updated.getCostPrice()) != 0;
    var before = priceService.listPrices(id);
    if (hasGuide || costChanged) {
      String source = requested.getGuidePriceSource() == null ? existing.getGuidePriceSource() : requested.getGuidePriceSource();
      if (!"manual".equals(source) && !"auto".equals(source)) {
        throw new IllegalArgumentException("指导价来源不正确");
      }
      updated.setGuidePriceSource(source);
      validateGuidePrice(updated, existing);
      if ("auto".equals(source)) {
        var coefficients = jdbc.queryForList(
            "SELECT price_coefficient FROM slab_guide_price_settings WHERE id=1 FOR SHARE", BigDecimal.class);
        if (coefficients.isEmpty() || coefficients.getFirst().compareTo(updated.getGuidePriceCoefficient()) != 0) {
          throw new FieldValidationException("guidePriceCoefficient", "跟随配置指导价必须使用当前有效系数");
        }
      }
    }
    // A change of cost requires a full repricing. Otherwise write only the submitted columns.
    if (costChanged) {
      updateById(updated);
      priceService.replacePrices(id, levels);
      priceService.requireCompletePrices(id);
    } else {
      if (hasGuide) {
        jdbc.update("UPDATE slab_inventory SET guide_price=?,guide_price_coefficient=?,guide_price_source=? WHERE id=?",
            updated.getGuidePrice(), updated.getGuidePriceCoefficient(), updated.getGuidePriceSource(), id);
      }
      if (!levels.isEmpty()) priceService.saveLevels(id, levels, false);
    }
    session.clearCache();
    updated = attachPrices(getById(id));
    CatalogPricing.attach(jdbc, "slab", List.of(updated));
    var changes = collectChanges(existing, before, updated);
    if (!changes.isEmpty()) {
      operationLogService.record(updated, "PRICE_UPDATE", existing.getSourceStatus(), updated.getSourceStatus(), null, null, "MANUAL", changes);
    }
    return stateActivities.attach("slab", "supply-chain", List.of(updated)).getFirst();
  }

  public record BatchPrice(BigDecimal cost, String mode, BigDecimal guide, Map<Long, BigDecimal> levels) {
    BigDecimal coefficient(BigDecimal value, boolean isGuide) {
      if (value == null || value.signum() < 0 || (!isGuide && value.signum() == 0)) {
        throw new IllegalArgumentException("请填写有效的价格或系数");
      }
      if (value.stripTrailingZeros().scale() > 2) throw new IllegalArgumentException("价格和系数最多保留两位小数");
      if ("coefficient".equals(mode)) return value;
      if (!"amount".equals(mode)) throw new IllegalArgumentException("定价方式不正确");
      if (cost.signum() == 0) throw new IllegalArgumentException("成本价为零，请按系数定价");
      return value.divide(cost, 2, RoundingMode.HALF_UP);
    }

    BigDecimal amount(BigDecimal input, BigDecimal rate) {
      return "amount".equals(mode) ? input : cost.multiply(rate).setScale(2, RoundingMode.HALF_UP);
    }
  }

  /** The caller locks and authorizes this slab. Untouched columns keep their original mode and audit data. */
  @Transactional
  public SlabInventory batchPrice(SlabInventory item, BatchPrice patch) {
    lifecycle.requireSupplyChain();
    Long id = item.getId();
    BigDecimal cost = item.getCostPrice();
    if (cost == null || patch.cost() == null || patch.cost().compareTo(cost) != 0) {
      throw new OperationBlockedException("成本价已变化，请刷新后重试");
    }
    if (patch.levels() == null || patch.guide() == null && patch.levels().isEmpty()) {
      throw new IllegalArgumentException("请至少填写一项价格或系数");
    }
    var before = priceService.listPrices(id);
    if (patch.guide() != null) {
      var coefficient = patch.coefficient(patch.guide(), true);
      jdbc.update("UPDATE slab_inventory SET guide_price=?,guide_price_coefficient=?,guide_price_source='manual' WHERE id=?",
          patch.amount(patch.guide(), coefficient), coefficient, id);
    }
    if (!patch.levels().isEmpty()) {
      var changes = patch.levels().entrySet().stream().map(entry -> {
        var price = new SlabPrice();
        var coefficient = patch.coefficient(entry.getValue(), false);
        price.setStoreLevelId(entry.getKey());
        price.setPriceSource("manual");
        price.setCostPrice(cost);
        price.setPriceCoefficient(coefficient);
        price.setPrice(patch.amount(entry.getValue(), coefficient));
        return price;
      }).toList();
      priceService.saveLevels(id, changes, false);
    }
    session.clearCache();
    var updated = attachPrices(getById(id));
    var changes = collectChanges(item,before,updated);
    if (!changes.isEmpty()) operationLogService.record(updated,"PRICE_UPDATE",item.getSourceStatus(),updated.getSourceStatus(),null,null,"MANUAL",changes);
    CatalogPricing.attach(jdbc, "slab", List.of(updated));
    return updated;
  }

  @org.springframework.beans.factory.annotation.Autowired
  private org.mybatis.spring.SqlSessionTemplate session;

  @Transactional
  public boolean deleteFromManagement(Long id, String reason, String detail) {
    lifecycle.lock(ProductLifecycleService.Kind.SLAB,id);
    if(lifecycle.isSupplyChain()) {
      lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB,id,"recycle",normalizeOptionalText(reason),normalizeOptionalText(detail));
      return true;
    }
    throw new org.springframework.security.access.AccessDeniedException("运营端不能删除商品");
  }

  @Transactional
  public boolean purgeFromRecycle(Long id) {
    return removeById(id);
  }

  @Transactional
  public boolean purgeFromRecycleBatch(List<Long> ids) {
    List<Long> normalizedIds = new LinkedHashSet<>(ids == null ? List.<Long>of() : ids)
        .stream()
        .filter(Objects::nonNull)
        .toList();
    if (normalizedIds.isEmpty()) {
      throw new IllegalArgumentException("请选择大板");
    }
    List<SlabInventory> inventory = listByIds(normalizedIds);
    inventory.forEach(item -> com.zdm.platform.security.DataScope.requireAccess(identityProvider.require(), item.getCreatedByAccountId()));
    if (inventory.size() != normalizedIds.size()
        || inventory.stream().anyMatch(item -> lifecycle.isSupplyChain() ? !"recycle".equals(item.getSourceStatus()) : (Boolean.TRUE.equals(item.getOperationsDeleted()) || !"recycle".equals(item.getStatus())))) {
      throw new IllegalArgumentException("只有回收站中的大板可以彻底删除");
    }
    purgeRecycleItems(inventory);
    return true;
  }

  @Transactional
  public int clearRecycle() {
    List<SlabInventory> inventory = lambdaQuery()
        .gt(!lifecycle.isSupplyChain(), SlabInventory::getStock, 0)
        .eq(lifecycle.isSupplyChain(),SlabInventory::getSourceStatus,"recycle")
        .eq(!lifecycle.isSupplyChain(),SlabInventory::getStatus,"recycle")
        .eq(!lifecycle.isSupplyChain(),SlabInventory::getOperationsDeleted,false)
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), SlabInventory::getCreatedByAccountId, identityProvider.require().accountId())
        .list();
    if (inventory.isEmpty()) {
      return 0;
    }
    purgeRecycleItems(inventory);
    return inventory.size();
  }

  private void purgeRecycleItems(List<SlabInventory> inventory) {
    inventory.forEach(item -> removeById(item.getId()));
  }

  private SlabInventory requireDeletable(Long id) {
    SlabInventory inventory = getById(id);
    if (inventory == null) {
      throw new OperationBlockedException("大板不存在或已被删除");
    }
    if (!Set.of("warehouse", "selling").contains(inventory.effectiveState(false))) {
      throw new OperationBlockedException("只有仓库中或已上架的大板可以删除");
    }
    return inventory;
  }

  @Transactional
  public void checkClearRecycle() {
    List<SlabInventory> items = lambdaQuery()
        .gt(!lifecycle.isSupplyChain(), SlabInventory::getStock, 0)
        .eq(lifecycle.isSupplyChain(), SlabInventory::getSourceStatus, "recycle")
        .eq(!lifecycle.isSupplyChain(), SlabInventory::getStatus, "recycle")
        .eq(!lifecycle.isSupplyChain(), SlabInventory::getOperationsDeleted, false)
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), SlabInventory::getCreatedByAccountId, identityProvider.require().accountId())
        .list();
    if (items.isEmpty()) { throw new IllegalArgumentException("回收站暂无大板"); }
    checkAction(items.stream().map(SlabInventory::getId).toList(), "purge");
  }

  @Transactional
  public void checkAction(List<Long> ids, String action) {
    if (ids == null || ids.isEmpty()) { throw new IllegalArgumentException("请选择大板"); }
    for (Long id : ids.stream().distinct().sorted().toList()) {
      lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
      SlabInventory item = getById(id);
      String state = item.effectiveState(lifecycle.isSupplyChain());
      if (lifecycle.isSupplyChain() && "recycle".equals(state) && Integer.valueOf(0).equals(item.getStock())) {
        if ("restore".equals(action)) { continue; }
        if ("purge".equals(action)) { throw new OperationBlockedException("库存为 0 的大板不能彻底删除，请先放回并转入“已售完”"); }
      }
      if ("purge".equals(action)) {
        if (lifecycle.isSupplyChain() ? !"recycle".equals(state)
            : Boolean.TRUE.equals(item.getOperationsDeleted()) || !"recycle".equals(state)) {
          throw new OperationBlockedException("只有本端回收站中的大板可以彻底删除");
        }
        continue;
      }

      String target = switch (action) {
        case "shelf" -> "selling";
        case "offShelf" -> "offShelf";
        case "restore" -> "warehouse";
        case "delete" -> "recycle";
        default -> throw new IllegalArgumentException("不支持的操作");
      };
      if ("selling".equals(target)) {
        lifecycle.requireSupplyChain();
        validateShelfInformation(item);
      }
      lifecycle.checkSourceTransition(ProductLifecycleService.Kind.SLAB, id, target);
    }
  }

  /** One transaction per slab. Revalidate ownership, source and stock under the same row lock. */
  @Transactional(propagation = org.springframework.transaction.annotation.Propagation.REQUIRES_NEW)
  public String restoreFromRecycle(long id, boolean allowSoldOut) {
    lifecycle.requireSupplyChain();
    var locked = lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
    if (!"recycle".equals(locked.get("source_status"))) {
      throw new OperationBlockedException("商品状态已变化，当前不在回收站，请刷新列表核对。");
    }
    if (((Number) locked.get("stock")).intValue() > 0) {
      lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, id, "warehouse");
      return "warehouse";
    }
    if (!allowSoldOut) {
      throw new OperationBlockedException("库存已变为 0，大板仍在回收站，请刷新后确认是否转入已售完。");
    }
    SlabInventory item = getById(id);
    jdbc.update("UPDATE slab_inventory SET source_status='soldOut' WHERE id=?", id);
    operationLogService.record(item, "SOLD_OUT", "recycle", "soldOut", null, null, "MANUAL", Map.of());
    return "soldOut";
  }

  @Transactional
  public void updateStatuses(List<Long> ids, String status, String reason, String detail) {
    if(ids==null || ids.isEmpty()) { throw new IllegalArgumentException("请选择大板"); }
    ids.stream().distinct().sorted().forEach(id -> {
      if ("selling".equals(status)) {
        lifecycle.requireSupplyChain();
        lifecycle.lock(ProductLifecycleService.Kind.SLAB, id);
        validateShelfInformation(getById(id));
      }
      lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB,id,status,reason,detail);
    });
  }

  private String normalizeOptionalText(String value) {
    if (value == null || value.isBlank()) {
      return null;
    }
    return value.trim();
  }

  private String statusOperationType(String beforeStatus, String afterStatus) {
    if ("warehouse".equals(beforeStatus) && "selling".equals(afterStatus)) {
      return "SHELF";
    }
    if ("selling".equals(beforeStatus) && "offShelf".equals(afterStatus)) {
      return "OFF_SHELF";
    }
    if ("recycle".equals(beforeStatus) && "warehouse".equals(afterStatus)) {
      return "RESTORE_RECYCLE";
    }
    if ("soldOut".equals(afterStatus)) {
      return "SOLD_OUT";
    }
    return "STATUS_UPDATE";
  }

  private Map<String, Object> creationDetails(SlabInventory created) {
    return operationLogService.creationSnapshot(
        SlabInventoryLogDetails.creationDetails(created, lifecycle.isSupplyChain()));
  }

  private Map<String, Object> collectChanges(
      SlabInventory before, List<SlabPrice> beforePrices, SlabInventory after) {
    return SlabInventoryLogDetails.collectChanges(before, beforePrices, after);
  }

  private void applyCreationMetadata(SlabInventory inventory) {
    String publisherType = normalizePublisherType(inventory.getPublisherType());
    inventory.setPublisherType(publisherType);
    inventory.setCreatedAt(LocalDateTime.now());
    if (API_PUBLISHER.equals(publisherType)) {
      if (!"selling".equals(inventory.getStatus())) {
        inventory.setStatus("warehouse");
      }
      inventory.setCreatedByAccountId(identityProvider.require().accountId());
      return;
    }
    if (!"selling".equals(inventory.getStatus())) {
      inventory.setStatus("warehouse");
    }
    CurrentIdentity identity = identityProvider.require();
    inventory.setCreatedByAccountId(identity.accountId());
  }

  private String normalizePublisherType(String publisherType) {
    if (publisherType == null || publisherType.isBlank() || PLATFORM_PUBLISHER.equals(publisherType)) {
      return PLATFORM_PUBLISHER;
    }
    if (API_PUBLISHER.equals(publisherType)) {
      return API_PUBLISHER;
    }
    throw new IllegalArgumentException("发布类型不正确");
  }

  private void validateShelfInformation(SlabInventory inventory) {
    validateMeasurements(inventory);
    // Loaded under the business lock and data scope check: these are existing references,
    // not newly selected uploads owned by the current operating client.
    validateMedia(inventory, inventory);
    referenceCatalog.validateShelfReferences(inventory);
    if (inventory.getSupplierId() == null
        || inventory.getVarietyId() == null
        || inventory.getOriginId() == null
        || inventory.getTextureId() == null
        || inventory.getColorId() == null
        || inventory.getGradeId() == null
        || inventory.getLengthMm() == null
        || inventory.getWidthMm() == null
        || inventory.getThicknessMm() == null) {
      throw new OperationBlockedException("请完善大板基础信息后再上架");
    }
  }

  private void validateGuidePrice(SlabInventory inventory, SlabInventory existing) {
    if (inventory.getCostPrice() == null
        && inventory.getGuidePrice() == null
        && inventory.getGuidePriceCoefficient() == null) {
      return;
    }
    if (inventory.getCostPrice() == null || inventory.getCostPrice().signum() < 0) {
      throw FieldValidationException.withHint("costPrice", "成本价、指导价系数和指导价不能为空且不能小于0", "请输入大于或等于0的成本价");
    }
    if (inventory.getGuidePrice() == null || inventory.getGuidePrice().signum() < 0) {
      throw FieldValidationException.withHint("guidePrice", "成本价、指导价系数和指导价不能为空且不能小于0", "请输入大于或等于0的指导价");
    }
    if (inventory.getGuidePriceCoefficient() == null || inventory.getGuidePriceCoefficient().signum() < 0) {
      throw FieldValidationException.withHint("guidePriceCoefficient", "成本价、指导价系数和指导价不能为空且不能小于0", "请输入大于或等于0的指导价系数");
    }
    if (!CatalogPricing.matchesPrice(inventory.getCostPrice(), inventory.getGuidePriceCoefficient(),
        inventory.getGuidePrice(), inventory.getGuidePriceSource(),
        existing == null ? null : existing.getGuidePriceCoefficient(), existing == null ? null : existing.getGuidePrice())) {
      throw new FieldValidationException("guidePrice", "指导价必须等于成本价按指导价系数计算后的结果");
    }
  }

  public SlabPublishOptions listPublishOptions() {
    return referenceCatalog.listPublishOptions();
  }

  public void validateReferences(SlabInventory inventory) {
    validateMeasurements(inventory);
    validateMedia(inventory, null);
    referenceCatalog.validateSelectableReferences(inventory, null);
  }

  private void validateReferencesForUpdate(SlabInventory existing, SlabInventory inventory) {
    validateMeasurements(inventory);
    validateMedia(inventory, existing);
    referenceCatalog.validateSelectableReferences(inventory, existing);
  }

  private void validateMeasurements(SlabInventory inventory) {
    BigDecimal[] measurements = {
      inventory.getLengthMm(),
      inventory.getWidthMm(),
      inventory.getThicknessMm(),
      inventory.getToleranceMm(),
      inventory.getCorner1LengthMm(),
      inventory.getCorner1WidthMm(),
      inventory.getCorner2LengthMm(),
      inventory.getCorner2WidthMm(),
      inventory.getCorner3LengthMm(),
      inventory.getCorner3WidthMm(),
      inventory.getCorner4LengthMm(),
      inventory.getCorner4WidthMm()
    };
    for (BigDecimal measurement : measurements) {
      if (measurement != null
          && (measurement.signum() <= 0 || measurement.stripTrailingZeros().scale() > 2)) {
        throw new OperationBlockedException("尺寸和扣角必须是大于0且最多2位小数的数字");
      }
    }
  }

  private SlabInventory attachPrices(SlabInventory inventory) {
    attachMediaUrls(inventory);
    inventory.setMarkupPrices(priceService.listPrices(inventory.getId()));
    return stateActivities.attach("slab","supply-chain",List.of(inventory)).getFirst();
  }

  private void validateMedia(SlabInventory inventory, SlabInventory existing) {
    requireMediaType(
        "mainImageMediaId", inventory.getMainImageMediaId(), existing == null ? null : existing.getMainImageMediaId(),
        "image", "请上传商品主图");
    requireMediaType(
        "scanImageMediaId", inventory.getScanImageMediaId(), existing == null ? null : existing.getScanImageMediaId(),
        "image", "请上传扫描图");
    requireMediaType(
        "designImageMediaId", inventory.getDesignImageMediaId(), existing == null ? null : existing.getDesignImageMediaId(),
        "image", "请上传设计图");
    if (inventory.getVideoMediaId() != null) {
      requireMediaType(
          "videoMediaId", inventory.getVideoMediaId(), existing == null ? null : existing.getVideoMediaId(),
          "video", "商品视频格式不正确");
      requireMediaType(
          "videoCoverMediaId", inventory.getVideoCoverMediaId(), existing == null ? null : existing.getVideoCoverMediaId(),
          "image", "商品视频封面不存在");
    } else if (inventory.getVideoCoverMediaId() != null) {
      throw new OperationBlockedException("商品视频不存在");
    }
  }

  private void requireMediaType(
      String field, Long mediaId, Long existingMediaId, String mediaType, String emptyMessage) {
    if (mediaId == null) {
      throw new FieldValidationException(field, emptyMessage);
    }
    MediaAsset asset = java.util.Objects.equals(mediaId, existingMediaId)
        ? mediaAssetService.requireReferencedAvailableForUpdate(mediaId)
        : mediaAssetService.requireAvailable(mediaId);
    if (!mediaType.equals(asset.getMediaType())) {
      throw FieldValidationException.withHint(field, "媒体文件类型不正确", "媒体文件类型不正确，请重新上传");
    }
  }

  private void syncMediaReferences(SlabInventory inventory) {
    syncMediaReferences(inventory, null);
  }

  private void syncMediaReferences(SlabInventory inventory, SlabInventory existing) {
    Map<String, Long> references = new LinkedHashMap<>();
    references.put("mainImage", inventory.getMainImageMediaId());
    references.put("scanImage", inventory.getScanImageMediaId());
    references.put("designImage", inventory.getDesignImageMediaId());
    references.put("video", inventory.getVideoMediaId());
    references.put("videoCover", inventory.getVideoCoverMediaId());
    mediaReferenceService.replace("SLAB", inventory.getId(), references);
    boolean videoReferenceChanged = existing == null
        || !java.util.Objects.equals(existing.getVideoMediaId(), inventory.getVideoMediaId())
        || !java.util.Objects.equals(existing.getVideoCoverMediaId(), inventory.getVideoCoverMediaId());
    if (videoReferenceChanged) {
      mediaAssetService.linkDerivedMedia(inventory.getVideoCoverMediaId(), inventory.getVideoMediaId());
    }
  }

  private void attachMediaUrls(SlabInventory inventory) {
    if (inventory == null) {
      return;
    }
    inventory.setMainImageUrl(mediaAssetService.publicUrl(inventory.getMainImageMediaId()));
    inventory.setScanImageUrl(mediaAssetService.publicUrl(inventory.getScanImageMediaId()));
    inventory.setDesignImageUrl(mediaAssetService.publicUrl(inventory.getDesignImageMediaId()));
    inventory.setVideoUrl(mediaAssetService.publicUrl(inventory.getVideoMediaId()));
    inventory.setVideoCoverUrl(mediaAssetService.publicUrl(inventory.getVideoCoverMediaId()));
  }
  @Override
  public SlabInventory getById(java.io.Serializable id) {
    SlabInventory entity = super.getById(id);
    if (entity != null) {
      com.zdm.platform.security.DataScope.requireAccess(
          identityProvider.require(), entity.getCreatedByAccountId());
    }
    return entity;
  }

}

package com.zdm.platform.inventory;

import com.zdm.platform.common.CatalogId;
import com.zdm.platform.common.OperationBlockedException;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.zdm.platform.account.CreatorAwareService;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.media.MediaCleanupService;
import com.zdm.platform.media.MediaReferenceService;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.CurrentIdentityProvider;
import java.io.Serializable;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class FinishedProductService extends CreatorAwareService<FinishedProductMapper, FinishedProduct> {
  private static final String MEDIA_DOMAIN = "FINISHED_PRODUCT";
  private static final String PLATFORM_PUBLISHER = "平台发布";

  private final com.fasterxml.jackson.databind.ObjectMapper objectMapper = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules()
      .configure(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
  @org.springframework.beans.factory.annotation.Autowired
  private CatalogSpecChanges specChanges;
  private static final CatalogSpecChanges.Kind SPEC_KIND = CatalogSpecChanges.Kind.FINISHED;
  private final ProductLifecycleService lifecycle;
  private final FinishedProductPriceService priceService;
  private final FinishedProductGuidePriceService guidePriceService;
  private final FinishedProductVariantMapper variantMapper;
  private final FinishedProductAttributeEntryMapper attributeEntryMapper;
  private final JdbcTemplate jdbcTemplate;
  private final MediaAssetService mediaAssetService;
  private final MediaCleanupService mediaCleanupService;
  private final MediaReferenceService mediaReferenceService;
  private final CurrentIdentityProvider identityProvider;
  private final FinishedProductDetailContent detailContent;
  private final FinishedProductListDetails listDetails;
  private final FinishedProductWriteValidator writeValidator;
  private final FinishedOperationLogService operationLogs;

  public FinishedProductService(
      FinishedProductPriceService priceService,
      FinishedProductGuidePriceService guidePriceService,
      FinishedProductVariantMapper variantMapper,
      FinishedProductAttributeEntryMapper attributeEntryMapper,
      JdbcTemplate jdbcTemplate,
      MediaAssetService mediaAssetService,
      MediaCleanupService mediaCleanupService,
      MediaReferenceService mediaReferenceService,
      CurrentIdentityProvider identityProvider,
      FinishedOperationLogService operationLogs, ProductLifecycleService lifecycle) {
    this.lifecycle = lifecycle;
    this.operationLogs = operationLogs;
    this.priceService = priceService;
    this.guidePriceService = guidePriceService;
    this.variantMapper = variantMapper;
    this.attributeEntryMapper = attributeEntryMapper;
    this.jdbcTemplate = jdbcTemplate;
    this.mediaAssetService = mediaAssetService;
    this.mediaCleanupService = mediaCleanupService;
    this.mediaReferenceService = mediaReferenceService;
    this.identityProvider = identityProvider;
    this.detailContent = new FinishedProductDetailContent(mediaAssetService);
    this.writeValidator = new FinishedProductWriteValidator(jdbcTemplate, mediaAssetService,
        identityProvider, detailContent, lifecycle);
    this.listDetails = new FinishedProductListDetails(priceService, guidePriceService,
        variantMapper, attributeEntryMapper, jdbcTemplate, mediaAssetService);
  }

  @org.springframework.beans.factory.annotation.Autowired
  private ProductAttributeVersionService attributeVersions;

  public record AttributeTemplateOption(Long categoryId, Long versionId, Integer versionNo, Integer revision,
      com.fasterxml.jackson.databind.JsonNode content) {}

  public List<AttributeTemplateOption> attributeTemplateOptions() {
    return jdbcTemplate.query("""
        SELECT version.category_id, version.id, version.version_no, version.revision, version.content
        FROM category_template_versions version
        JOIN product_categories category ON category.id = version.category_id
        WHERE category.scope = 'finished' AND category.tenant_id IS NULL
          AND category.status = 'enabled' AND version.state = 'published'
          AND (? OR version.created_by_account_id = ?)
          AND NOT EXISTS (SELECT 1 FROM category_template_versions newer
            WHERE newer.category_id = version.category_id AND newer.state = 'published'
              AND newer.version_no > version.version_no)
        ORDER BY version.category_id
        """, (row, index) -> {
          try {
            return new AttributeTemplateOption(row.getLong("category_id"), row.getLong("id"),
                row.getInt("version_no"), row.getInt("revision"), new com.fasterxml.jackson.databind.ObjectMapper().readTree(row.getString("content")));
          } catch (com.fasterxml.jackson.core.JsonProcessingException error) {
            throw new IllegalStateException("属性模板配置读取失败", error);
          }
        }, com.zdm.platform.security.DataScope.isAll(identityProvider.require()), identityProvider.require().accountId());
  }

  @org.springframework.beans.factory.annotation.Autowired
  private ProductStateActivityService stateActivities;

  public List<FinishedProduct> listWithDetails() {
    List<FinishedProduct> products = lambdaQuery()
        .ne(lifecycle.isSupplyChain(), FinishedProduct::getSourceStatus, "purged")
        .eq(!lifecycle.isSupplyChain(), FinishedProduct::getOperationsDeleted, false)
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), FinishedProduct::getCreatedByAccountId, identityProvider.require().accountId())
        .orderByDesc(FinishedProduct::getCreatedAt)
        .orderByDesc(FinishedProduct::getId)
        .list();
    if (lifecycle.isSupplyChain()) {
      var history = specChanges.sourceHistory(SPEC_KIND, products.stream().map(FinishedProduct::getId).toList());
      products.forEach(p -> p.presentSupplyChanges(history.getOrDefault(p.getId(), List.of())));
    } else {
      attachOperationsChanges(products);
    }
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",supplierNames.attach(listDetails.attach(products)));
  }

  public FinishedProduct visibleDetail(Long id) {
    FinishedProduct product = lambdaQuery()
        .eq(FinishedProduct::getId, id)
        .eq(FinishedProduct::getOperationsDeleted, false)
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()),
            FinishedProduct::getCreatedByAccountId, identityProvider.require().accountId())
        .one();
    return product;
  }

  public FinishedProduct withDetails(FinishedProduct product) {
    var rendered = attachDetails(product);
    if (rendered == null) { return null; }
    if (lifecycle.isSupplyChain()) {
      rendered.presentSupplyChanges(specChanges.sourceHistory(SPEC_KIND, rendered.getId()));
    } else if ("admin".equals(identityProvider.require().clientCode())) {
      rendered.presentChanges(specChanges.editorTasks(SPEC_KIND, rendered.getId(), CatalogSpecChanges.OPERATIONS));
    }
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",List.of(rendered)).getFirst();
  }

  List<FinishedProduct> withListDetails(List<FinishedProduct> products) {
    return forStoreCatalog(creatorNames.attachAll(listDetails.attach(products)));
  }

  private void attachOperationsChanges(List<FinishedProduct> products) {
    var tasks = specChanges.tasks(SPEC_KIND, products.stream().map(FinishedProduct::getId).toList(), List.of(0L));
    products.forEach(p -> p.presentChanges(tasks.getOrDefault(new CatalogSpecChanges.Owner(p.getId(),0),List.of())));
  }

  List<FinishedProduct> forStoreCatalog(List<FinishedProduct> products) {
    var tasks = specChanges.tasks(SPEC_KIND, products.stream().map(FinishedProduct::getId).toList(),List.of(0L));
    for (var p : products) {
      var hidden = CatalogSpecChanges.pricing(tasks.getOrDefault(new CatalogSpecChanges.Owner(p.getId(),0),List.of()));
      if (hidden.isEmpty()) continue;
      var visible = p.getVariants().stream().filter(v -> !hidden.contains(v.getId())).toList();
      p.setVariants(visible);
      p.setGuidePrices(p.getGuidePrices().stream().filter(v -> !hidden.contains(v.getSkuId())).toList());
      p.setMarkupPrices(p.getMarkupPrices().stream().filter(v -> !hidden.contains(v.getSkuId())).toList());
      p.setSpecDimensions(CatalogSpecChanges.visibleDimensions(p.getSpecDimensions(),visible,
          (dim,values) -> new FinishedSpecDimension(dim.key(),dim.name(),values)));
    }
    return products;
  }

  @Transactional
  public FinishedProduct createWithDetails(FinishedProduct product) {
    lifecycle.requireSupplyChain();
    if ("offShelf".equals(product.getStatus())) { throw new IllegalArgumentException("已下架状态已取消"); }
    boolean publishNow="selling".equals(product.getStatus()) && !"接口获取".equals(product.getPublisherType());
    String publisher="接口获取".equals(product.getPublisherType())?"接口获取":PLATFORM_PUBLISHER;
    product.setStatus("warehouse");
    product.setSourceStatus("warehouse");
    product.setOperationsDeleted(true);
    if (product.getSpecDimensions() == null && product.getVariants() != null
        && product.getVariants().stream().anyMatch(v -> "layered".equals(v.getDisplayMode()))) {
      throw new IllegalArgumentException("请提供分层规格属性及顺序");
    }
    var binding = attributeVersions.bind("finished", product.getCategoryId(), product.getTemplateVersionId(), product.getTemplateRevision());
    product.setTemplateVersionId(binding.id());
    product.setTemplateRevision(binding.revision());
    product.setAttributeTemplateSnapshot(binding.content());
    attributeVersions.validate(binding.content(), product, null);
    CatalogSpecChanges.validateReactivationRequests(product.getVariants(), false);
    SupplyAvailability.normalize(product.getVariants(), List.of());
    writeValidator.validateAndNormalize(product);
    CurrentIdentity identity = identityProvider.require();
    product.setId(null);
    product.setPublisherType(publisher);
    product.setCreatedByAccountId(identity.accountId());
    product.setCreatedAt(LocalDateTime.now());
    CatalogId.FINISHED.insert(id -> {
      product.setId(id);
      save(product);
    });
    var groups = replaceDetails(product);
    var deletedDrafts = specChanges.archiveDrafts(SPEC_KIND, product.getId(), product.getDeletedSpecDrafts(),
        product.getVariants(), product.getAttributeTemplateSnapshot(), groups);
    syncMediaReferences(product, List.of());
    if(publishNow) { lifecycle.shelfDuringCreation(ProductLifecycleService.Kind.FINISHED,product.getId()); }
    FinishedProduct created = attachDetails(getById(product.getId()));
    var after = operationLogs.snapshot(created);
    if (!deletedDrafts.isEmpty()) {
      var history = specChanges.sourceHistory(SPEC_KIND, product.getId());
      specChanges.includeHistoryInLog(after, history);
      created.presentSupplyChanges(history);
    }
    operationLogs.record(created, null, after);
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",List.of(created)).getFirst();
  }

  @Transactional
  public FinishedProduct updateWithDetails(Long id, FinishedProduct product) {
    return updateWithDetails(id, product, false);
  }

  @Transactional
  public FinishedProduct updateWithDetails(Long id, FinishedProduct product, boolean editForm) {
    lifecycle.requireSupplyChain();
    lifecycle.lock(ProductLifecycleService.Kind.FINISHED, id);
    FinishedProduct existing = attachDetails(getById(id));
    if (existing != null && !List.of("warehouse", "selling").contains(existing.effectiveState(true))
        && !(editForm && "soldOut".equals(existing.effectiveState(true)))) {
      throw new IllegalArgumentException("当前供应链状态不能编辑商品");
    }
    if (existing == null) {
      throw new IllegalArgumentException("成品现货不存在或已被删除");
    }
    if (!java.util.Objects.equals(product.getStatus(), existing.effectiveState(true))) {
      throw new OperationBlockedException("商品状态已变化，请刷新后重试");
    }
    if (!java.util.Objects.equals(existing.getCategoryId(), product.getCategoryId())) {
      throw new IllegalArgumentException("编辑商品不能切换分类");
    }
    Map<String, Object> before = operationLogs.snapshot(attachDetails(existing));
    var editAudit = operationLogs.prepareSupplyEdit(existing);
    if (product.getSpecDimensions() == null) {
      product.setSpecDimensions(existing.getSpecDimensions());
    }
    if (product.getAttributeDisplayOrder() == null) { product.setAttributeDisplayOrder(existing.getAttributeDisplayOrder()); }
    product.setStatus(existing.getStatus());
    product.setSourceStatus(existing.getSourceStatus());
    product.setOperationsDeleted(existing.getOperationsDeleted());
    CatalogSpecChanges.checkRevision(product.getExpectedSpecRevision(), existing.getSpecRevision());
    product.retainShelfHistory(existing.isFirstShelved());
    if (product.getVariants() != null && product.getVariants().isEmpty()) {
      throw new IllegalArgumentException("至少保留一个规格");
    }
    CatalogSpecChanges.validateReactivationRequests(product.getVariants(), true);
    var oldCosts = sourceCosts(existing);
    var removed = new LinkedHashSet<>(oldCosts.keySet());
    var changedCosts = new LinkedHashSet<Long>();
    ProductAttributeVersionService.requireBinding(product.getTemplateVersionId(), product.getTemplateRevision(), existing.getTemplateVersionId(), existing.getTemplateRevision(), existing.getAttributeTemplateSnapshot());
    product.setTemplateVersionId(existing.getTemplateVersionId());
    product.setTemplateRevision(existing.getTemplateRevision());
    product.setAttributeTemplateSnapshot(existing.getAttributeTemplateSnapshot());
    attributeVersions.validate(existing.getAttributeTemplateSnapshot(), product, attachDetails(existing));
    var unchangedAttributeValues = attributeVersions.unchangedProductAttributes(product, existing);
    if (existing.isFirstShelved() && product.getVariants() != null) {
      CatalogSpecChanges.validateSavedVariants(existing.getVariants(),product.getVariants(),existing.getSpecDimensions(),product.getSpecDimensions());
    }
    SupplyAvailability.normalize(product.getVariants(), existing.getVariants());
    writeValidator.validateAndNormalize(product, existing.getSupplierId());
    specChanges.restoreReferencedSkus(SPEC_KIND, id, existing.getVariants(), product.getVariants(), existing.getSpecDimensions());
    boolean updatedSku = (existing.isFirstShelved()
        && CatalogSpecChanges.updatedExistingSku(existing.getVariants(), product.getVariants()))
        || CatalogSpecChanges.changedDisplayOrder(existing.getVariants(), product.getVariants(),
          existing.getSpecDimensions(), product.getSpecDimensions());
    if (product.getAttributes() != null) {
      product.getAttributes().forEach(entry -> {
        if (unchangedAttributeValues.containsKey(entry.getAttributeId())) { entry.setValue(unchangedAttributeValues.get(entry.getAttributeId())); }
      });
    }
    product.setGuidePrice(existing.getGuidePrice());
    product.setId(id);
    product.setPublisherType(existing.getPublisherType());
    product.setCreatedByAccountId(existing.getCreatedByAccountId());
    product.setCreatedAt(existing.getCreatedAt());
    ProductStockState.FINISHED.changing(jdbcTemplate, id, existing.getTotalStock(), product.getTotalStock());
    updateById(product);
    if ("soldOut".equals(existing.effectiveState(true))
        || (product.getTotalStock() == 0 && !SupplyAvailability.allowsOversell(product.getVariants()))) {
      jdbcTemplate.update("UPDATE finished_products SET supply_sold_out=TRUE WHERE id=?", id);
    }
    var groups = replaceDetails(product);
    var added = new LinkedHashSet<Long>();
    for (var v : product.getVariants()) {
      removed.remove(v.getId());
      if (!oldCosts.containsKey(v.getId())) added.add(v.getId());
      else if (!java.util.Objects.equals(oldCosts.get(v.getId()), v.getCostPrice() == null ? null
          : v.getCostPrice().setScale(2,java.math.RoundingMode.HALF_UP))) changedCosts.add(v.getId());
    }
    var deletedDrafts = specChanges.archiveDrafts(SPEC_KIND, id, product.getDeletedSpecDrafts(),
        product.getVariants(), product.getAttributeTemplateSnapshot(), groups);
    specChanges.sourceSaved(SPEC_KIND,id,added,removed,existing.isFirstShelved(),!Boolean.TRUE.equals(existing.getOperationsDeleted()),
        updatedSku,editAudit.before(),editAudit.stores(),
        product.getVariants().stream().filter(variant -> added.contains(variant.getId())).toList(), deletedDrafts,
        CatalogSpecImageLog.atRemoval(editAudit.images(), existing.getVariants(), removed,
            product.getRemovedSpecImages(), product.getSpecDimensions()));
    if (!changedCosts.isEmpty() || !added.isEmpty() || !removed.isEmpty()) {
      changedCosts.addAll(added);
      lifecycle.reprice(ProductLifecycleService.Kind.FINISHED,id,changedCosts);
    }
    syncMediaReferences(product, existing.getVariants());
    FinishedProduct updated = attachDetails(getById(id));
    boolean logSupplyEdit = editForm || !editAudit.images().equals(CatalogSpecImageLog.capture(updated.getVariants()));
    if (!logSupplyEdit) {
      var after = operationLogs.snapshot(updated);
      specChanges.includeHistoryInLog(before, editAudit.sourceHistory());
      specChanges.includeHistoryInLog(after, specChanges.sourceHistory(SPEC_KIND, id));
      operationLogs.record(updated, before, after);
    }
    operationLogs.recordSupplyEdit(updated, editAudit, logSupplyEdit);
    updated.presentSupplyChanges(specChanges.sourceHistory(SPEC_KIND, id));
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",List.of(updated)).getFirst();
  }

  @Transactional
  public FinishedProduct updateSourceCosts(Long id, Map<Long, java.math.BigDecimal> requested) {
    lifecycle.requireSupplyChain();
    lifecycle.lock(ProductLifecycleService.Kind.FINISHED, id);
    FinishedProduct existing = attachDetails(getById(id));
    if (existing == null || !List.of("warehouse", "selling").contains(existing.getSourceStatus())) {
      throw new IllegalArgumentException("当前状态不能修改成本价");
    }
    Map<Long, java.math.BigDecimal> current = sourceCosts(existing);
    if (requested.size() != current.size() || !requested.keySet().equals(current.keySet())) {
      throw new IllegalArgumentException("商品规格已变化，请刷新后重试");
    }
    for (java.math.BigDecimal cost : requested.values()) {
      if (cost == null || cost.signum() < 0 || cost.stripTrailingZeros().scale() > 2) {
        throw new IllegalArgumentException("请完善每个规格的成本价");
      }
    }
    boolean changed = requested.entrySet().stream()
        .anyMatch(entry -> current.get(entry.getKey()) == null
            || current.get(entry.getKey()).compareTo(entry.getValue()) != 0);
    if (!changed) { return existing; }
    Map<String, Object> before = operationLogs.snapshot(existing);
    requested.forEach((skuId, cost) -> {
      int updated = jdbcTemplate.update(
          "UPDATE finished_product_variants SET cost_price=? WHERE id=? AND finished_product_id=? AND spec_deleted=FALSE",
          cost, skuId, id);
      if (updated != 1) { throw new IllegalArgumentException("商品规格已变化，请刷新后重试"); }
    });
    lifecycle.reprice(ProductLifecycleService.Kind.FINISHED, id);
    FinishedProduct updated = attachDetails(getById(id));
    operationLogs.record(updated, before, operationLogs.snapshot(updated));
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",List.of(updated)).getFirst();
  }

  public void checkSourceShelf(Long id) {
    lifecycle.checkSourceTransition(ProductLifecycleService.Kind.FINISHED, id, "selling");
  }

  @Transactional
  public void checkOperationsShelf(Long id) {
    if (lifecycle.isSupplyChain()) { throw new org.springframework.security.access.AccessDeniedException("此操作属于运营管理平台"); }
    lifecycle.lock(ProductLifecycleService.Kind.FINISHED, id);
    FinishedProduct product = attachDetails(getById(id));
    lifecycle.requireFinishedOperational(product);
    validateOperationsShelf(product);
  }

  private void validateOperationsShelf(FinishedProduct product) {
    if (!"warehouse".equals(product.getStatus())) { throw new OperationBlockedException("当前成品现货状态不允许上架"); }
    if (product.getMainImageMediaId() == null || product.getVideoMediaId() == null) {
      throw new OperationBlockedException("请完善商品图片或视频后再上架");
    }
    // These IDs come from the locked persisted product, not from an upload request.
    List<Long> imageIds = product.getMainImageMediaIds() == null || product.getMainImageMediaIds().isEmpty()
        ? List.of(product.getMainImageMediaId()) : product.getMainImageMediaIds();
    for (Long imageId : imageIds) {
      if (!"image".equals(mediaAssetService.requireReferencedAvailableForUpdate(imageId).getMediaType())) {
        throw new OperationBlockedException("请完善商品图片后再上架");
      }
    }
    if (!"video".equals(mediaAssetService.requireReferencedAvailableForUpdate(product.getVideoMediaId()).getMediaType())) {
      throw new OperationBlockedException("请完善商品视频后再上架");
    }
    if (product.getCategoryId() == null || product.getSupplierId() == null
        || !StringUtils.hasText(product.getName()) || !StringUtils.hasText(product.getDetail())) {
      throw new OperationBlockedException("请完善商品基础信息后再上架");
    }
    if (product.getTotalStock() == null || product.getTotalStock() <= 0
        || product.getVariants() == null || product.getVariants().isEmpty()) {
      throw new OperationBlockedException("请完善商品规格与库存后再上架");
    }
    for (FinishedProductVariant variant : product.getVariants()) {
      if (variant.getCostPrice() == null || variant.getCostPrice().signum() < 0) {
        throw new OperationBlockedException("请完善商品成本价后再上架");
      }
      var guides = product.getGuidePrices().stream().filter(price -> variant.getId().equals(price.getSkuId())).toList();
      if (guides.size() != 1 || guides.getFirst().getPriceCoefficient() == null || guides.getFirst().getPriceCoefficient().signum() < 0
          || guides.getFirst().getPrice() == null || guides.getFirst().getPrice().signum() < 0) {
        throw new OperationBlockedException("请完善每条规格的指导价后再上架");
      }
    }
    if (!CatalogSpecChanges.pricing(specChanges.tasks(SPEC_KIND,product.getId(),0)).isEmpty()) {
      throw new OperationBlockedException("请完善新增规格价格后再上架");
    }
    priceService.requireCompletePrices(product.getId(), product.getVariants());
  }

  @Transactional
  public FinishedProduct updateOperationWithDetails(Long id, FinishedProduct request, boolean priceOnly) {
    lifecycle.lock(ProductLifecycleService.Kind.FINISHED, id);
    FinishedProduct existing = attachDetails(getById(id));
    if (existing == null) { throw new IllegalArgumentException("运营商品不存在"); }
    lifecycle.requireFinishedOperational(existing);
    if ("soldOut".equals(existing.effectiveState(false))) { throw new OperationBlockedException("统一库存已售完，不能修改运营商品"); }
    if (request.getTemplateVersionId() != null || request.getTemplateRevision() != null) {
      ProductAttributeVersionService.requireBinding(request.getTemplateVersionId(), request.getTemplateRevision(), existing.getTemplateVersionId(), existing.getTemplateRevision(), existing.getAttributeTemplateSnapshot());
    }
    Map<String,Object> before = operationLogs.snapshot(existing);
    boolean specActivatedOrRemoved = false;
    if (priceOnly) {
      var tasks = specChanges.editorTasks(SPEC_KIND, id, CatalogSpecChanges.OPERATIONS);
      CatalogSpecChanges.checkRevision(request.getExpectedSpecRevision(),existing.getOperationsSpecRevision());
      var costs = sourceCosts(existing);
      var guides = request.getGuidePrices();
      var tiers = request.getMarkupPrices();
      if (guides == null || tiers == null) throw new IllegalArgumentException("请完善价格");
      var removals = request.getRemovedSkuIds();
      var archives = CatalogSpecChanges.editableRemovals(tasks, removals);
      var priced = guides.stream().map(FinishedProductGuidePrice::getSkuId).collect(java.util.stream.Collectors.toSet());
      var activePrices = priced.stream().filter(costs::containsKey).collect(java.util.stream.Collectors.toSet());
      var pricing = CatalogSpecChanges.pricing(tasks);
      if ((removals.isEmpty() && priced.isEmpty()) || priced.stream().anyMatch(sku -> !costs.containsKey(sku) && !archives.containsKey(sku))
          || guides.size() != priced.size()
          || (!tiers.isEmpty() && !tiers.stream().map(FinishedProductPrice::getSkuId).collect(java.util.stream.Collectors.toSet()).equals(priced))
          || (archives.isEmpty() && pricing.isEmpty() && removals.isEmpty() && !activePrices.equals(costs.keySet()))) {
        throw new IllegalArgumentException(CatalogSpecChanges.STALE);
      }
      var confirmed = new LinkedHashSet<>(activePrices);
      confirmed.retainAll(pricing);
      specActivatedOrRemoved = !confirmed.isEmpty() || !removals.isEmpty();
      specChanges.projectEditLog(SPEC_KIND, id, CatalogSpecChanges.OPERATIONS, before, tasks, specActivatedOrRemoved);
      if (!activePrices.isEmpty()) {
        var activeGuides = guides.stream().filter(price -> activePrices.contains(price.getSkuId())).toList();
        var activeTiers = tiers.stream().filter(price -> activePrices.contains(price.getSkuId())).toList();
        activeGuides.forEach(price -> requireSourceCost(costs.get(price.getSkuId()), price.getCostPrice()));
        activeTiers.forEach(price -> requireSourceCost(costs.get(price.getSkuId()), price.getCostPrice()));
        existing.setVariants(existing.getVariants().stream().filter(v -> activePrices.contains(v.getId())).toList());
        existing.setGuidePrices(activeGuides);
        existing.setMarkupPrices(activeTiers);
        writeValidator.validatePrices(existing);
        priceService.replacePrices(id,activeTiers);
        guidePriceService.replacePrices(id,activeGuides);
        if (!confirmed.isEmpty()) {
          priceService.requireCompletePrices(id,existing.getVariants());
        }
        jdbcTemplate.update("UPDATE finished_products SET guide_price=(SELECT g.price FROM finished_product_guide_prices g "
            + "JOIN finished_product_variants v ON v.id=g.sku_id WHERE g.finished_product_id=? ORDER BY v.sku_order,v.id LIMIT 1) WHERE id=?",id,id);
      }
      var editedArchives = new LinkedHashMap<Long, com.fasterxml.jackson.databind.node.ObjectNode>();
      for (var guide : guides) {
        var task = archives.get(guide.getSkuId());
        if (task == null) continue;
        var saved = task.snapshot();
        var cost = CatalogSpecChanges.decimal(saved.path("variant").path("costPrice"));
        var requestedTiers = tiers.stream().filter(price -> price.getSkuId().equals(guide.getSkuId())).toList();
        requireSourceCost(cost, guide.getCostPrice());
        requestedTiers.forEach(price -> requireSourceCost(cost, price.getCostPrice()));
        var previousGuide = saved.path("guide").isObject()
            ? List.of(objectMapper.convertValue(saved.get("guide"), FinishedProductGuidePrice.class))
            : List.<FinishedProductGuidePrice>of();
        var previousTiers = new java.util.ArrayList<FinishedProductPrice>();
        saved.path("tiers").forEach(price -> previousTiers.add(objectMapper.convertValue(price, FinishedProductPrice.class)));
        var nextGuide = guidePriceService.normalizePrices(id, List.of(guide), previousGuide, true).getFirst();
        var nextTiers = priceService.normalizePrices(id, requestedTiers, previousTiers, true);
        var next = specChanges.operationsPriceSnapshot(SPEC_KIND, task, nextGuide, nextTiers);
        if (!saved.equals(next)) editedArchives.put(task.skuId(), next);
      }
      specChanges.finishOperations(SPEC_KIND,id,activePrices,removals,editedArchives);
    } else {
      String current = existing.getStatus();
      String target = request.getStatus();
      boolean offShelfOperation = "offShelf".equals(request.getOperation());
      boolean allowed = switch (current) {
        case "warehouse" -> List.of("selling", "recycle").contains(target) && !offShelfOperation;
        case "selling" -> offShelfOperation ? "warehouse".equals(target) : "recycle".equals(target);
        case "recycle" -> "warehouse".equals(target) && !offShelfOperation;
        default -> false;
      };
      if (!allowed) { throw new IllegalArgumentException("当前商品状态不允许此操作"); }
      if ("selling".equals(request.getStatus())) { validateOperationsShelf(existing); }
      existing.setStatus(request.getStatus());
      boolean offShelf = "offShelf".equals(request.getOperation());
      if (offShelf) {
        if (!"selling".equals(before.get("状态")) || !"warehouse".equals(request.getStatus()) || request.getOffShelfReason() == null || request.getOffShelfReason().isBlank()) {
          throw new IllegalArgumentException("请选择下架原因并从已上架下架回仓库");
        }
        if (request.getOffShelfReason().length() > 80 || request.getOffShelfDetail() != null && request.getOffShelfDetail().length() > 500) { throw new IllegalArgumentException("下架说明超出长度限制"); }
      }
      // attachDetails renders source content for responses; never persist it during an operation-only update.
      lambdaUpdate().eq(FinishedProduct::getId, id)
          .set(FinishedProduct::getStatus, existing.getStatus())



          .update();
    }
    FinishedProduct updated = attachDetails(getById(id));
    if ("offShelf".equals(request.getOperation())) { updated.setOffShelfReason(request.getOffShelfReason()); updated.setOffShelfDetail(request.getOffShelfDetail()); }
    var editorTasks = specChanges.editorTasks(SPEC_KIND, id, CatalogSpecChanges.OPERATIONS);
    updated.presentChanges(editorTasks);
    var after = operationLogs.snapshot(updated);
    if (priceOnly) {
      specChanges.projectEditLog(SPEC_KIND, id, CatalogSpecChanges.OPERATIONS, after, editorTasks, specActivatedOrRemoved);
    }
    if (specActivatedOrRemoved) {
      operationLogs.recordSpecOperation(updated, before, after);
    } else {
      operationLogs.recordOperation(updated, before, after, "offShelf".equals(request.getOperation()) ? "OFF_SHELF" : null);
    }
    return stateActivities.attach("finished",lifecycle.isSupplyChain()?"supply-chain":"admin",List.of(updated)).getFirst();
  }

  private Map<Long,java.math.BigDecimal> sourceCosts(FinishedProduct product) {
    Map<Long,java.math.BigDecimal> costs = new LinkedHashMap<>();
    if (product.getVariants() != null) { product.getVariants().forEach(v -> costs.put(v.getId(), v.getCostPrice()==null?null:v.getCostPrice().setScale(2,java.math.RoundingMode.HALF_UP))); }
    return costs;
  }
  private void requireSourceCost(java.math.BigDecimal cost, java.math.BigDecimal requested) {
    if (cost == null || requested == null || cost.compareTo(requested) != 0) {
      throw new org.springframework.security.access.AccessDeniedException("运营端不能修改来源商品成本价");
    }
  }
  @Transactional
  public FinishedProduct sourceTransition(Long id, String target, String reason, String detail) {
    lifecycle.sourceTransition(ProductLifecycleService.Kind.FINISHED,id,target,reason,detail);
    return withDetails(getById(id));
  }

  public boolean cleanupTemporaryMedia(Long mediaId) {
    mediaAssetService.requireAvailable(mediaId);
    mediaCleanupService.enqueueAfterCommit(List.of(mediaId), "取消未保存的成品现货媒体");
    return true;
  }

  @org.springframework.beans.factory.annotation.Autowired
  private CatalogRecyclePurge recyclePurge;

  public OperationsBatchShelfService.Result clearRecycle() {
    boolean supply = lifecycle.isSupplyChain();
    var actor = identityProvider.require();
    var ids = lambdaQuery().select(FinishedProduct::getId)
        .gt(FinishedProduct::getTotalStock, 0)
        .eq(supply, FinishedProduct::getSourceStatus, "recycle")
        .eq(!supply, FinishedProduct::getStatus, "recycle")
        .eq(!supply, FinishedProduct::getOperationsDeleted, false)
        .eq(!com.zdm.platform.security.DataScope.isAll(actor), FinishedProduct::getCreatedByAccountId, actor.accountId())
        .orderByAsc(FinishedProduct::getId).list();
    return recyclePurge.purge(ids.stream().map(FinishedProduct::getId).toList(), this::removeById);
  }

  @Override
  @Transactional
  public boolean removeById(Serializable id) {
    Long productId = Long.valueOf(id.toString());
    if (lifecycle.isSupplyChain()) {
      lifecycle.sourceTransition(ProductLifecycleService.Kind.FINISHED, productId, "purged");
    } else {
      lifecycle.purgeOperations(ProductLifecycleService.Kind.FINISHED, productId);
    }
    return true;
  }

  private CatalogSpecGroups.Write replaceDetails(FinishedProduct product) {
    Long productId = product.getId();
    Map<Long, FinishedProductVariant> existing = variantMapper.selectList(
        Wrappers.lambdaQuery(FinishedProductVariant.class)
            .eq(FinishedProductVariant::getFinishedProductId, productId)).stream()
        .collect(java.util.stream.Collectors.toMap(FinishedProductVariant::getId, java.util.function.Function.identity()));
    // Validate every supplied ID before applying any SKU changes.
    for (FinishedProductVariant variant : product.getVariants()) {
      if (variant.getId() != null && !existing.containsKey(variant.getId())) {
        throw new IllegalArgumentException("SKU 不属于当前商品");
      }
    }
    var groups = new CatalogSpecGroups.Write(product.getSpecDimensions(), existing, product.getVariants());
    long lastOrder = specChanges.lastSkuOrder(SPEC_KIND, productId);
    boolean single = product.getVariants().stream().noneMatch(variant -> "layered".equals(variant.getDisplayMode()));
    long singleOrder = 0;
    for (FinishedProductVariant variant : product.getVariants()) {
      variant.setFinishedProductId(productId);
      if (variant.getId() == null) {
        variant.setSkuOrder(single ? ++singleOrder : ++lastOrder);
        CatalogId.FINISHED_SKU.insert(id -> {
          variant.setId(id);
          variantMapper.insert(variant);
        });
      } else {
        variant.setSkuOrder(single ? ++singleOrder : existing.get(variant.getId()).getSkuOrder());
        variant.setCreatedAt(existing.get(variant.getId()).getCreatedAt());
        variant.setStatus(existing.get(variant.getId()).getStatus());
        variantMapper.updateById(variant);
      }
    }
    // Labels are snapshots in price rows; keep them aligned when a SKU is renamed.
    product.getVariants().forEach(variant -> {
      jdbcTemplate.update("UPDATE finished_product_guide_prices SET variant_label=? WHERE finished_product_id=? AND sku_id=?",
          variant.getVariantLabel(), productId, variant.getId());
      jdbcTemplate.update("UPDATE finished_product_prices SET variant_label=? WHERE finished_product_id=? AND sku_id=?",
          variant.getVariantLabel(), productId, variant.getId());
    });

    attributeEntryMapper.delete(Wrappers.lambdaQuery(FinishedProductAttributeEntry.class)
        .eq(FinishedProductAttributeEntry::getFinishedProductId, productId));
    if (product.getAttributes() != null) {
      product.getAttributes().forEach(entry -> {
        entry.setId(null);
        entry.setFinishedProductId(productId);
        attributeEntryMapper.insert(entry);
      });
    }

    if (!lifecycle.isSupplyChain()) {
      priceService.replacePrices(productId, product.getMarkupPrices());
      guidePriceService.replacePrices(productId, product.getGuidePrices());
    }
    return groups;
  }

  private void syncMediaReferences(FinishedProduct product, List<FinishedProductVariant> previous) {
    Map<String, Long> media = new LinkedHashMap<>();
    media.put("mainImage", product.getMainImageMediaId());
    for (int index = 1; index < product.getMainImageMediaIds().size(); index++) {
      media.put("mainImage" + (index + 1), product.getMainImageMediaIds().get(index));
    }
    media.put("video", product.getVideoMediaId());
    media.putAll(detailContent.references(product.getDetail()));
    CatalogSpecImage.collect(product.getVariants(), previous, product.getSpecDimensions(), media, mediaAssetService);
    specChanges.retainRemovedImages(SPEC_KIND, product.getId(), media, mediaAssetService);
    mediaReferenceService.replace(MEDIA_DOMAIN, product.getId(), media);
  }

  @org.springframework.beans.factory.annotation.Autowired
  private CatalogSupplierNames supplierNames;

  private FinishedProduct attachDetails(FinishedProduct product) {
    if (product == null) {
      return null;
    }
    supplierNames.attach(List.of(product));
    attachCatalogContent(product);
    product.setMarkupPrices(priceService.listPrices(product.getId()));
    product.setGuidePrices(guidePriceService.listPrices(product.getId()));
    product.setVariants(variantMapper.selectList(Wrappers.lambdaQuery(FinishedProductVariant.class)
        .eq(FinishedProductVariant::getFinishedProductId, product.getId())
        .orderByAsc(FinishedProductVariant::getSkuOrder, FinishedProductVariant::getId)));
    CatalogSpecImage.attach(jdbcTemplate, MEDIA_DOMAIN, Map.of(product.getId(), product.getVariants()));
    return product;
  }

  void attachCatalogContent(FinishedProduct product) {
    attachCatalogContent(product, false);
  }

  void attachCatalogContent(FinishedProduct product, boolean publicMediaOnly) {
    List<Long> imageIds = jdbcTemplate.queryForList("""
        SELECT media_id FROM media_references
        WHERE business_domain = ? AND business_id = ?
          AND field_key IN ('mainImage', 'mainImage2', 'mainImage3', 'mainImage4', 'mainImage5')
        ORDER BY field_key
        """, Long.class, MEDIA_DOMAIN, product.getId());
    if (imageIds.isEmpty() && product.getMainImageMediaId() != null) {
      imageIds = List.of(product.getMainImageMediaId());
    }
    product.setMainImageMediaIds(imageIds);
    if (publicMediaOnly) {
      product.setMainImageUrls(imageIds.stream().map(mediaAssetService::publicImageUrl)
          .filter(java.util.Objects::nonNull).toList());
      product.setMainImageUrl(mediaAssetService.publicImageUrl(product.getMainImageMediaId()));
      product.setVideoUrl(mediaAssetService.readablePublicUrl(product.getVideoMediaId()));
      product.setDetail(detailContent.renderPublic(product.getDetail()));
    } else {
      product.setMainImageUrls(imageIds.stream().map(mediaAssetService::publicUrl).toList());
      product.setMainImageUrl(mediaAssetService.publicUrl(product.getMainImageMediaId()));
      product.setVideoUrl(mediaAssetService.publicUrl(product.getVideoMediaId()));
      product.setDetail(detailContent.render(product.getDetail()));
    }
    product.setAttributes(attributeEntryMapper.selectList(
        Wrappers.lambdaQuery(FinishedProductAttributeEntry.class)
            .eq(FinishedProductAttributeEntry::getFinishedProductId, product.getId())
            .orderByAsc(FinishedProductAttributeEntry::getId)));
  }
  @Override
  public FinishedProduct getById(java.io.Serializable id) {
    FinishedProduct entity = super.getById(id);
    if (entity != null) {
      com.zdm.platform.security.DataScope.requireAccess(
          identityProvider.require(), entity.getCreatedByAccountId());
      if (lifecycle.isSupplyChain() && Integer.valueOf(0).equals(entity.getTotalStock())) {
        entity.loadSupplyAvailability(SupplyAvailability.allowsOversell(jdbcTemplate, "finished_products", entity.getId()));
      }
    }
    return entity;
  }

}

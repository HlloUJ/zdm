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
public class AccessoryProductService extends CreatorAwareService<AccessoryProductMapper, AccessoryProduct> {
  private static final String MEDIA_DOMAIN = "ACCESSORY_PRODUCT";
  private static final String PLATFORM_PUBLISHER = "平台发布";

  private final com.fasterxml.jackson.databind.ObjectMapper objectMapper = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules()
      .configure(com.fasterxml.jackson.databind.DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);
  @org.springframework.beans.factory.annotation.Autowired
  private CatalogSpecChanges specChanges;
  private static final CatalogSpecChanges.Kind SPEC_KIND = CatalogSpecChanges.Kind.ACCESSORY;
  private final AccessoryLifecycleService lifecycle;
  private final AccessoryProductPriceService priceService;
  private final AccessoryProductGuidePriceService guidePriceService;
  private final AccessoryProductVariantMapper variantMapper;
  private final AccessoryProductAttributeEntryMapper attributeEntryMapper;
  private final JdbcTemplate jdbcTemplate;
  private final MediaAssetService mediaAssetService;
  private final MediaCleanupService mediaCleanupService;
  private final MediaReferenceService mediaReferenceService;
  private final CurrentIdentityProvider identityProvider;
  private final AccessoryProductDetailContent detailContent;
  private final AccessoryProductListDetails listDetails;
  private final AccessoryProductWriteValidator writeValidator;
  private final AccessoryOperationLogService operationLogs;

  public AccessoryProductService(
      AccessoryProductPriceService priceService,
      AccessoryProductGuidePriceService guidePriceService,
      AccessoryProductVariantMapper variantMapper,
      AccessoryProductAttributeEntryMapper attributeEntryMapper,
      JdbcTemplate jdbcTemplate,
      MediaAssetService mediaAssetService,
      MediaCleanupService mediaCleanupService,
      MediaReferenceService mediaReferenceService,
      CurrentIdentityProvider identityProvider,
      AccessoryOperationLogService operationLogs, AccessoryLifecycleService lifecycle) {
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
    this.detailContent = new AccessoryProductDetailContent(mediaAssetService);
    this.writeValidator = new AccessoryProductWriteValidator(jdbcTemplate, mediaAssetService,
        identityProvider, detailContent, lifecycle);
    this.listDetails = new AccessoryProductListDetails(priceService, guidePriceService,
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
        WHERE category.scope = 'accessory' AND category.tenant_id IS NULL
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
  private AccessoryStateActivityService stateActivities;

  public List<AccessoryProduct> listWithDetails() {
    List<AccessoryProduct> products = lambdaQuery()
        .ne(lifecycle.isSupplyChain(), AccessoryProduct::getSourceStatus, "purged")
        .apply(!lifecycle.isSupplyChain(), SupplyAvailability.listedCondition("accessory"))
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), AccessoryProduct::getCreatedByAccountId, identityProvider.require().accountId())
        .orderByDesc(AccessoryProduct::getCreatedAt)
        .orderByDesc(AccessoryProduct::getId)
        .list();
    if (lifecycle.isSupplyChain()) {
      var history = specChanges.sourceHistory(SPEC_KIND, products.stream().map(AccessoryProduct::getId).toList());
      products.forEach(p -> p.presentSupplyChanges(history.getOrDefault(p.getId(), List.of())));
    }
    CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, products);
    return stateActivities.attach("accessory","supply-chain",listDetails.attach(products));
  }

  AccessoryProduct lockPricing(Long id) {
    lifecycle.lock(AccessoryLifecycleService.Kind.ACCESSORY, id);
    return withDetails(visibleDetail(id));
  }

  public AccessoryProduct visibleDetail(Long id) {
    AccessoryProduct product = lambdaQuery()
        .eq(AccessoryProduct::getId, id)
        .ne(AccessoryProduct::getSourceStatus, "purged")
        .eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()),
            AccessoryProduct::getCreatedByAccountId, identityProvider.require().accountId())
        .one();
    return product;
  }

  public AccessoryProduct withDetails(AccessoryProduct product) {
    var rendered = attachDetails(product);
    if (rendered == null) { return null; }
    if (lifecycle.isSupplyChain()) {
      rendered.presentSupplyChanges(specChanges.sourceHistory(SPEC_KIND, rendered.getId()));
    }
    CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(rendered));
    return stateActivities.attach("accessory","supply-chain",List.of(rendered)).getFirst();
  }

  List<AccessoryProduct> withListDetails(List<AccessoryProduct> products) {
    return forStoreCatalog(creatorNames.attachAll(listDetails.attach(products)));
  }

  List<AccessoryProduct> forStoreCatalog(List<AccessoryProduct> products) {
    var tasks = specChanges.tasks(SPEC_KIND, products.stream().map(AccessoryProduct::getId).toList(),List.of(0L));
    for (var p : products) {
      var hidden = CatalogSpecChanges.pricing(tasks.getOrDefault(new CatalogSpecChanges.Owner(p.getId(),0),List.of()));
      if (hidden.isEmpty()) continue;
      var visible = p.getVariants().stream().filter(v -> !hidden.contains(v.getId())).toList();
      p.setVariants(visible);
      p.setGuidePrices(p.getGuidePrices().stream().filter(v -> !hidden.contains(v.getSkuId())).toList());
      p.setMarkupPrices(p.getMarkupPrices().stream().filter(v -> !hidden.contains(v.getSkuId())).toList());
      p.setSpecDimensions(CatalogSpecChanges.visibleDimensions(p.getSpecDimensions(),visible,
          (dim,values) -> new AccessorySpecDimension(dim.key(),dim.name(),values)));
    }
    return products;
  }

  @Transactional
  public AccessoryProduct createWithDetails(AccessoryProduct product) {
    lifecycle.requireSupplyChain();
    if ("offShelf".equals(product.getStatus())) { throw new IllegalArgumentException("已下架状态已取消"); }
    String publisher="接口获取".equals(product.getPublisherType())?"接口获取":PLATFORM_PUBLISHER;
    product.setStatus("warehouse");
    product.setSourceStatus("warehouse");
    product.setOperationsDeleted(false);
    product.setGuidePrice(null);
    product.setGuidePrices(List.of());
    product.setMarkupPrices(List.of());
    if (product.getSpecDimensions() == null && product.getVariants() != null
        && product.getVariants().stream().anyMatch(v -> "layered".equals(v.getDisplayMode()))) {
      throw new IllegalArgumentException("请提供分层规格属性及顺序");
    }
    var binding = attributeVersions.bind("accessory", product.getCategoryId(), product.getTemplateVersionId(), product.getTemplateRevision());
    product.setTemplateVersionId(binding.id());
    product.setTemplateRevision(binding.revision());
    product.setAttributeTemplateSnapshot(binding.content());
    attributeVersions.validate(binding.content(), product, null);
    CatalogSpecChanges.validateReactivationRequests(product.getVariants(), false);
    if (product.getVariants() != null) product.getVariants().forEach(variant -> variant.setCostPrice(null));
    SupplyAvailability.normalize(product.getVariants(), List.of());
    writeValidator.validateAndNormalize(product);
    CurrentIdentity identity = identityProvider.require();
    product.setId(null);
    product.setPublisherType(publisher);
    product.setCreatedByAccountId(identity.accountId());
    product.setCreatedAt(LocalDateTime.now());
    CatalogId.ACCESSORY.insert(id -> {
      product.setId(id);
      save(product);
    });
    var groups = replaceDetails(product);
    var deletedDrafts = specChanges.archiveDrafts(SPEC_KIND, product.getId(), product.getDeletedSpecDrafts(),
        product.getVariants(), product.getAttributeTemplateSnapshot(), groups);
    syncMediaReferences(product, List.of());
    AccessoryProduct created = attachDetails(getById(product.getId()));
    var after = operationLogs.snapshot(created);
    if (!deletedDrafts.isEmpty()) {
      var history = specChanges.sourceHistory(SPEC_KIND, product.getId());
      specChanges.includeHistoryInLog(after, history);
      created.presentSupplyChanges(history);
    }
    operationLogs.record(created, null, after);
    if (created.getPricingStatus() == null) CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(created));
    return stateActivities.attach("accessory","supply-chain",List.of(created)).getFirst();
  }

  @Transactional
  public AccessoryProduct updateWithDetails(Long id, AccessoryProduct product) {
    return updateWithDetails(id, product, false);
  }

  @Transactional
  public AccessoryProduct updateWithDetails(Long id, AccessoryProduct product, boolean editForm) {
    lifecycle.requireSupplyChain();
    lifecycle.lock(AccessoryLifecycleService.Kind.ACCESSORY, id);
    AccessoryProduct existing = attachDetails(getById(id));
    if (existing != null && !List.of("warehouse", "selling").contains(existing.effectiveState(true))
        && !(editForm && "soldOut".equals(existing.effectiveState(true)))) {
      throw new IllegalArgumentException("当前供应链状态不能编辑商品");
    }
    if (existing == null) {
      throw new IllegalArgumentException("配件不存在或已被删除");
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
    if (product.getVariants() != null) {
      product.getVariants().forEach(variant -> {
        Long key = variant.getId() != null ? variant.getId() : variant.getReactivatedFromSkuId();
        variant.setCostPrice(oldCosts.get(key));
      });
    }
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
    writeValidator.validateAndNormalize(product);
    specChanges.restoreReferencedSkus(SPEC_KIND, id, existing.getVariants(), product.getVariants(), existing.getSpecDimensions());
    product.setTotalStock(CatalogSpecChanges.stockOf(product.getVariants()));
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
    ProductStockState.ACCESSORY.changing(jdbcTemplate, id, existing.getTotalStock(), product.getTotalStock());
    updateById(product);
    if ("soldOut".equals(existing.effectiveState(true))
        || (product.getTotalStock() == 0 && !SupplyAvailability.allowsOversell(product.getVariants()))) {
      jdbcTemplate.update("UPDATE accessory_products SET supply_sold_out=TRUE WHERE id=?", id);
    }
    var groups = replaceDetails(product);
    var added = new LinkedHashSet<Long>();
    for (var v : product.getVariants()) {
      removed.remove(v.getId());
      if (!oldCosts.containsKey(v.getId())) added.add(v.getId());
    }
    var deletedDrafts = specChanges.archiveDrafts(SPEC_KIND, id, product.getDeletedSpecDrafts(),
        product.getVariants(), product.getAttributeTemplateSnapshot(), groups);
    specChanges.sourceSaved(SPEC_KIND,id,added,removed,existing.isFirstShelved(),false,
        updatedSku,editAudit.before(),editAudit.stores(),
        product.getVariants().stream().filter(variant -> added.contains(variant.getId())).toList(), deletedDrafts,
        CatalogSpecImageLog.atRemoval(editAudit.images(), existing.getVariants(), removed,
            product.getRemovedSpecImages(), product.getSpecDimensions()));
    if (!added.isEmpty() || !removed.isEmpty()) {
      // Only restored SKUs can already have a cost. Refresh the product guide after removals.
      var restored = product.getVariants().stream().filter(v -> added.contains(v.getId()) && v.getCostPrice() != null)
          .map(AccessoryProductVariant::getId).collect(java.util.stream.Collectors.toSet());
      if (!restored.isEmpty() || !removed.isEmpty()) lifecycle.reprice(AccessoryLifecycleService.Kind.ACCESSORY, id, restored);
    }
    if (!added.isEmpty() && existing.isFirstShelved()) specChanges.releasePriced(SPEC_KIND, List.of(id));
    syncMediaReferences(product, existing.getVariants());
    AccessoryProduct updated = attachDetails(getById(id));
    boolean logSupplyEdit = editForm || !editAudit.images().equals(CatalogSpecImageLog.capture(updated.getVariants()));
    if (!logSupplyEdit) {
      var after = operationLogs.snapshot(updated);
      specChanges.includeHistoryInLog(before, editAudit.sourceHistory());
      specChanges.includeHistoryInLog(after, specChanges.sourceHistory(SPEC_KIND, id));
      operationLogs.record(updated, before, after);
    }
    operationLogs.recordSupplyEdit(updated, editAudit, logSupplyEdit);
    updated.presentSupplyChanges(specChanges.sourceHistory(SPEC_KIND, id));
    if (updated.getPricingStatus() == null) CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(updated));
    return stateActivities.attach("accessory","supply-chain",List.of(updated)).getFirst();
  }

  @Transactional
  public AccessoryProduct updateSourceCosts(Long id, Map<Long, java.math.BigDecimal> requested) {
    lifecycle.requireSupplyChain();
    lifecycle.lock(AccessoryLifecycleService.Kind.ACCESSORY, id);
    AccessoryProduct existing = attachDetails(getById(id));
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
    var changed = requested.entrySet().stream()
        .filter(entry -> current.get(entry.getKey()) == null
            || current.get(entry.getKey()).compareTo(entry.getValue()) != 0)
        .map(Map.Entry::getKey).collect(java.util.stream.Collectors.toSet());
    if (changed.isEmpty()) { return existing; }
    Map<String, Object> before = operationLogs.snapshot(existing);
    changed.forEach(skuId -> {
      var cost = requested.get(skuId);
      int updated = jdbcTemplate.update(
          "UPDATE accessory_product_variants SET cost_price=? WHERE id=? AND accessory_product_id=? AND spec_deleted=FALSE",
          cost, skuId, id);
      if (updated != 1) { throw new IllegalArgumentException("商品规格已变化，请刷新后重试"); }
    });
    lifecycle.reprice(AccessoryLifecycleService.Kind.ACCESSORY, id, changed);
    specChanges.releasePriced(SPEC_KIND, List.of(id));
    AccessoryProduct updated = attachDetails(getById(id));
    operationLogs.record(updated, before, operationLogs.snapshot(updated));
    if (updated.getPricingStatus() == null) CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(updated));
    return stateActivities.attach("accessory","supply-chain",List.of(updated)).getFirst();
  }

  public void checkSourceShelf(Long id) {
    lifecycle.checkSourceTransition(AccessoryLifecycleService.Kind.ACCESSORY, id, "selling");
  }

  @Transactional
  public AccessoryProduct updateOperationWithDetails(Long id, AccessoryProduct request, boolean priceOnly) {
    lifecycle.lock(AccessoryLifecycleService.Kind.ACCESSORY, id);
    AccessoryProduct existing = attachDetails(getById(id));
    lifecycle.requireSupplyChain();
    if (!priceOnly) throw new org.springframework.security.access.AccessDeniedException("仅允许商品定价");
    if (existing == null || !List.of("warehouse","selling").contains(existing.effectiveState(true))) {
      throw new OperationBlockedException("当前状态不能编辑价格");
    }
    if (request.getTemplateVersionId() != null || request.getTemplateRevision() != null) {
      ProductAttributeVersionService.requireBinding(request.getTemplateVersionId(), request.getTemplateRevision(), existing.getTemplateVersionId(), existing.getTemplateRevision(), existing.getAttributeTemplateSnapshot());
    }
    Map<String,Object> before = operationLogs.snapshot(existing, false);
    CatalogSpecChanges.checkRevision(request.getExpectedSpecRevision(), existing.getSpecRevision());
    var costs = sourceCosts(existing);
    // Pricing is sparse. A missing guide or level is not a request to clear it.
    var guides = request.getGuidePrices() == null ? List.<AccessoryProductGuidePrice>of() : request.getGuidePrices();
    var tiers = request.getMarkupPrices() == null ? List.<AccessoryProductPrice>of() : request.getMarkupPrices();
    if ((guides.isEmpty() && tiers.isEmpty()) || !request.getRemovedSkuIds().isEmpty()) {
      throw new IllegalArgumentException("请填写要保存的价格");
    }
    var submitted = new LinkedHashMap<Long, java.math.BigDecimal>();
    for (var guide : guides) {
      if (submitted.containsKey(guide.getSkuId())) {
        throw new IllegalArgumentException("同一规格只能填写一条指导价");
      }
      submitted.put(guide.getSkuId(), guide.getCostPrice());
    }
    for (var tier : tiers) {
      var sku = tier.getSkuId();
      if (submitted.containsKey(sku) && (submitted.get(sku) == null || tier.getCostPrice() == null
          || submitted.get(sku).compareTo(tier.getCostPrice()) != 0)) {
        throw new IllegalArgumentException("同一规格的成本价不一致");
      }
      submitted.putIfAbsent(sku, tier.getCostPrice());
    }
    if (!costs.keySet().containsAll(submitted.keySet())) {
      throw new IllegalArgumentException(CatalogSpecChanges.STALE);
    }
    var revised = new java.util.HashSet<Long>();
    for (var entry : submitted.entrySet()) {
      Long sku = entry.getKey();
      var cost = entry.getValue();
      var saved = costs.get(sku);
      // The sheet supplies a read-only snapshot. Only the original editor sends
      // expectedCosts, which is required to set or change the cost itself.
      CatalogPricing.checkCost(request, sku, saved, cost, "skus." + sku + ".costPrice");
      if (saved != null && saved.compareTo(cost) == 0) continue;
      if (saved != null) revised.add(sku);
    }
    // An existing cost correction must not leave prices based on the old cost.
    // This check does not require finishing other SKUs in the same request.
    if (!revised.isEmpty()) {
      var fullTiers = tiers.stream().filter(p -> revised.contains(p.getSkuId())).toList();
      if (!guides.stream().map(AccessoryProductGuidePrice::getSkuId).collect(java.util.stream.Collectors.toSet()).containsAll(revised)
          || !fullTiers.stream().map(AccessoryProductPrice::getSkuId).collect(java.util.stream.Collectors.toSet()).containsAll(revised)) {
        throw new IllegalArgumentException("修改已有成本价时请完善该规格的指导价和门店价格");
      }
      priceService.replacePrices(id, fullTiers);
      priceService.requireCompletePrices(id, existing.getVariants().stream().filter(v -> revised.contains(v.getId())).toList());
    }
    for (var entry : submitted.entrySet()) {
      Long sku = entry.getKey();
      if (costs.get(sku) != null && !revised.contains(sku)) continue;
      var cost = entry.getValue();
      int changed = jdbcTemplate.update(
          "UPDATE accessory_product_variants SET cost_price=? WHERE id=? AND accessory_product_id=? AND spec_deleted=FALSE",
          cost, sku, id);
      if (changed != 1) throw new IllegalArgumentException(CatalogSpecChanges.STALE);
    }
    var incremental = tiers.stream().filter(p -> !revised.contains(p.getSkuId())).toList();
    if (!incremental.isEmpty()) priceService.saveChangedPrices(id, incremental);
    if (!guides.isEmpty()) {
      guidePriceService.replacePrices(id, guides);
      jdbcTemplate.update("UPDATE accessory_products SET guide_price=(SELECT g.price FROM accessory_product_guide_prices g "
          + "JOIN accessory_product_variants v ON v.id=g.sku_id WHERE g.accessory_product_id=? AND v.spec_deleted=FALSE ORDER BY v.sku_order,v.id LIMIT 1) WHERE id=?",id,id);
    }
    specChanges.releasePriced(SPEC_KIND, List.of(id));
    AccessoryProduct updated = attachDetails(getById(id));
    CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(updated));
    operationLogs.recordPriceOperation(updated, before, operationLogs.snapshot(updated, false), "商品定价");
    if (updated.getPricingStatus() == null) CatalogPricing.attach(jdbcTemplate, SPEC_KIND.key, List.of(updated));
    return stateActivities.attach("accessory","supply-chain",List.of(updated)).getFirst();
  }

  private Map<Long,java.math.BigDecimal> sourceCosts(AccessoryProduct product) {
    Map<Long,java.math.BigDecimal> costs = new LinkedHashMap<>();
    if (product.getVariants() != null) { product.getVariants().forEach(v -> costs.put(v.getId(), v.getCostPrice()==null?null:v.getCostPrice().setScale(2,java.math.RoundingMode.HALF_UP))); }
    return costs;
  }
  @Transactional
  public AccessoryProduct sourceTransition(Long id, String target, String reason, String detail) {
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,id,target,reason,detail);
    return withDetails(getById(id));
  }

  public boolean cleanupTemporaryMedia(Long mediaId) {
    mediaAssetService.requireAvailable(mediaId);
    mediaCleanupService.enqueueAfterCommit(List.of(mediaId), "取消未保存的配件媒体");
    return true;
  }

  @org.springframework.beans.factory.annotation.Autowired
  private CatalogRecyclePurge recyclePurge;

  public OperationsBatchShelfService.Result clearRecycle() {
    lifecycle.requireSupplyChain();
    boolean supply = lifecycle.isSupplyChain();
    var actor = identityProvider.require();
    var ids = lambdaQuery().select(AccessoryProduct::getId)
        .apply("inventory_opened=TRUE")
        .gt(AccessoryProduct::getTotalStock, 0)
        .eq(supply, AccessoryProduct::getSourceStatus, "recycle")
        .eq(!supply, AccessoryProduct::getStatus, "recycle")
        .eq(!supply, AccessoryProduct::getOperationsDeleted, false)
        .eq(!com.zdm.platform.security.DataScope.isAll(actor), AccessoryProduct::getCreatedByAccountId, actor.accountId())
        .orderByAsc(AccessoryProduct::getId).list();
    return recyclePurge.purge(ids.stream().map(AccessoryProduct::getId).toList(), this::removeById);
  }

  @Override
  @Transactional
  public boolean removeById(Serializable id) {
    Long productId = Long.valueOf(id.toString());
    lifecycle.requireSupplyChain();
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY, productId, "purged");
    return true;
  }

  private CatalogSpecGroups.Write replaceDetails(AccessoryProduct product) {
    Long productId = product.getId();
    Map<Long, AccessoryProductVariant> existing = variantMapper.selectList(
        Wrappers.lambdaQuery(AccessoryProductVariant.class)
            .eq(AccessoryProductVariant::getAccessoryProductId, productId)).stream()
        .collect(java.util.stream.Collectors.toMap(AccessoryProductVariant::getId, java.util.function.Function.identity()));
    // Validate every supplied ID before applying any SKU changes.
    for (AccessoryProductVariant variant : product.getVariants()) {
      if (variant.getId() != null && !existing.containsKey(variant.getId())) {
        throw new IllegalArgumentException("SKU 不属于当前商品");
      }
    }
    var groups = new CatalogSpecGroups.Write(product.getSpecDimensions(), existing, product.getVariants());
    long lastOrder = specChanges.lastSkuOrder(SPEC_KIND, productId);
    boolean single = product.getVariants().stream().noneMatch(variant -> "layered".equals(variant.getDisplayMode()));
    long singleOrder = 0;
    for (AccessoryProductVariant variant : product.getVariants()) {
      variant.setAccessoryProductId(productId);
      if (variant.getId() == null) {
        variant.setSkuOrder(single ? ++singleOrder : ++lastOrder);
        CatalogId.ACCESSORY_SKU.insert(id -> {
          variant.setId(id);
          variantMapper.insert(variant);
        });
      } else {
        variant.setSkuOrder(single ? ++singleOrder : existing.get(variant.getId()).getSkuOrder());
        variant.setCreatedAt(existing.get(variant.getId()).getCreatedAt());
        variant.setStatus(existing.get(variant.getId()).getStatus());
        variant.setCostPrice(existing.get(variant.getId()).getCostPrice());
        variantMapper.updateById(variant);
      }
    }
    // Labels are snapshots in price rows; keep them aligned when a SKU is renamed.
    product.getVariants().forEach(variant -> {
      jdbcTemplate.update("UPDATE accessory_product_guide_prices SET variant_label=? WHERE accessory_product_id=? AND sku_id=?",
          variant.getVariantLabel(), productId, variant.getId());
      jdbcTemplate.update("UPDATE accessory_product_prices SET variant_label=? WHERE accessory_product_id=? AND sku_id=?",
          variant.getVariantLabel(), productId, variant.getId());
    });

    attributeEntryMapper.delete(Wrappers.lambdaQuery(AccessoryProductAttributeEntry.class)
        .eq(AccessoryProductAttributeEntry::getAccessoryProductId, productId));
    if (product.getAttributes() != null) {
      product.getAttributes().forEach(entry -> {
        entry.setId(null);
        entry.setAccessoryProductId(productId);
        attributeEntryMapper.insert(entry);
      });
    }

    if (!lifecycle.isSupplyChain()) {
      priceService.replacePrices(productId, product.getMarkupPrices());
      guidePriceService.replacePrices(productId, product.getGuidePrices());
    }
    return groups;
  }

  private void syncMediaReferences(AccessoryProduct product, List<AccessoryProductVariant> previous) {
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

  private AccessoryProduct attachDetails(AccessoryProduct product) {
    if (product == null) {
      return null;
    }
    attachCatalogContent(product);
    product.setMarkupPrices(priceService.listPrices(product.getId()));
    product.setGuidePrices(guidePriceService.listPrices(product.getId()));
    product.setVariants(variantMapper.selectList(Wrappers.lambdaQuery(AccessoryProductVariant.class)
        .eq(AccessoryProductVariant::getAccessoryProductId, product.getId())
        .orderByAsc(AccessoryProductVariant::getSkuOrder, AccessoryProductVariant::getId)));
    CatalogSpecImage.attach(jdbcTemplate, MEDIA_DOMAIN, Map.of(product.getId(), product.getVariants()));
    return product;
  }

  void attachCatalogContent(AccessoryProduct product) {
    attachCatalogContent(product, false);
  }

  void attachCatalogContent(AccessoryProduct product, boolean publicMediaOnly) {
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
        Wrappers.lambdaQuery(AccessoryProductAttributeEntry.class)
            .eq(AccessoryProductAttributeEntry::getAccessoryProductId, product.getId())
            .orderByAsc(AccessoryProductAttributeEntry::getId)));
  }
  @Override
  public AccessoryProduct getById(java.io.Serializable id) {
    AccessoryProduct entity = super.getById(id);
    if (entity != null) {
      com.zdm.platform.security.DataScope.requireAccess(
          identityProvider.require(), entity.getCreatedByAccountId());
      if (Integer.valueOf(0).equals(entity.getTotalStock())) {
        entity.loadSupplyAvailability(SupplyAvailability.allowsOversell(jdbcTemplate, "accessory_products", entity.getId()));
      }
    }
    return entity;
  }

}

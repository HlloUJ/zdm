package com.zdm.platform.inventory;

import com.zdm.platform.common.FieldValidationException;

import com.zdm.platform.common.OperationBlockedException;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.zdm.platform.common.StoreLevelPricingDirectory;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.function.Function;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

@Service
public class AccessoryProductPriceService {
  private final AccessoryProductPriceMapper mapper;
  private final StoreLevelPricingDirectory storeLevelDirectory;
  private final AccessoryMarkupConfigurationMapper configurationMapper;

  public AccessoryProductPriceService(AccessoryProductPriceMapper mapper,
      StoreLevelPricingDirectory storeLevelDirectory, AccessoryMarkupConfigurationMapper configurationMapper) {
    this.mapper = mapper;
    this.configurationMapper = configurationMapper;
    this.storeLevelDirectory = storeLevelDirectory;
  }

  private List<AccessoryProductPrice> orderedPrices(List<Long> productIds) {
    return mapper.selectList(Wrappers.<AccessoryProductPrice>query()
        .in("accessory_product_id", productIds)
        .exists("SELECT 1 FROM accessory_product_variants v WHERE v.id=accessory_product_prices.sku_id "
            + "AND v.accessory_product_id=accessory_product_prices.accessory_product_id AND v.spec_deleted=FALSE")
        .orderByAsc("accessory_product_id", "(SELECT v.sku_order FROM accessory_product_variants v WHERE v.id=accessory_product_prices.sku_id)", "sku_id", "id"));
  }

  public List<AccessoryProductPrice> listPrices(Long productId) {
    return orderedPrices(List.of(productId));
  }

  public Map<Long, List<AccessoryProductPrice>> listPricesByProductIds(List<Long> productIds) {
    if (productIds.isEmpty()) return Map.of();
    return orderedPrices(productIds).stream().collect(Collectors.groupingBy(AccessoryProductPrice::getAccessoryProductId));
  }

  public void requireCompletePrices(Long productId, List<AccessoryProductVariant> variants) {
    List<AccessoryProductPrice> prices = listPrices(productId);
    Set<Long> expectedLevels = storeLevelDirectory.listOperationalPricingLevels().stream()
        .map(StoreLevelPricingDirectory.Level::id).collect(Collectors.toSet());
    if (expectedLevels.isEmpty()) {
      throw new OperationBlockedException("请先在门店级别管理配置门店级别");
    }
    for (AccessoryProductVariant variant : variants) {
      List<AccessoryProductPrice> skuPrices = prices.stream()
          .filter(price -> variant.getId().equals(price.getSkuId())
              && expectedLevels.contains(price.getStoreLevelId())).toList();
      Set<Long> actualLevels = skuPrices.stream().map(AccessoryProductPrice::getStoreLevelId).collect(Collectors.toSet());
      if (!actualLevels.equals(expectedLevels) || skuPrices.size() != expectedLevels.size()
          || skuPrices.stream().anyMatch(price -> price.getPriceCoefficient() == null || price.getPriceCoefficient().signum() < 0
              || price.getCostPrice() == null || price.getCostPrice().signum() < 0
              || price.getPrice() == null || price.getPrice().signum() < 0)) {
        throw new OperationBlockedException("请完善全部配件价格后再上架");
      }
    }
  }

  @Transactional
  public void replacePrices(Long productId, List<AccessoryProductPrice> requestedPrices) {
    var normalized = normalizePrices(productId, requestedPrices, listPrices(productId), false);
    if (normalized.isEmpty()) return;
    mapper.delete(Wrappers.<AccessoryProductPrice>lambdaQuery()
        .eq(AccessoryProductPrice::getAccessoryProductId, productId)
        .in(AccessoryProductPrice::getStoreLevelId, normalized.stream().map(AccessoryProductPrice::getStoreLevelId).distinct().toList())
        .in(AccessoryProductPrice::getSkuId, normalized.stream().map(AccessoryProductPrice::getSkuId).distinct().toList()));
    normalized.forEach(mapper::insert);
  }

  // Limit replacement to the exact submitted pairs. Independent IN lists would also
  // delete untouched prices when two specifications update different levels.
  @Transactional
  public void saveChangedPrices(Long productId, List<AccessoryProductPrice> requested) {
    var existing = listPrices(productId);
    var normalized = normalizePrices(productId, requested, existing, false, true);
    record Cell(Long sku, Long level) {}
    var changed = normalized.stream().map(p -> new Cell(p.getSkuId(), p.getStoreLevelId())).collect(Collectors.toSet());
    var replaced = existing.stream().filter(p -> changed.contains(new Cell(p.getSkuId(), p.getStoreLevelId())))
        .map(AccessoryProductPrice::getId).toList();
    if (!replaced.isEmpty()) mapper.deleteByIds(replaced);
    normalized.forEach(mapper::insert);
  }

  List<AccessoryProductPrice> normalizePrices(Long productId, List<AccessoryProductPrice> requestedPrices,
      List<AccessoryProductPrice> existingPrices, boolean preserveArchived) {
    return normalizePrices(productId, requestedPrices, existingPrices, preserveArchived, false);
  }

  private List<AccessoryProductPrice> normalizePrices(Long productId, List<AccessoryProductPrice> requestedPrices,
      List<AccessoryProductPrice> existingPrices, boolean preserveArchived, boolean partial) {
    Map<Long, String> levelNames = new LinkedHashMap<>();
    storeLevelDirectory.listOperationalPricingLevels().forEach(level -> levelNames.put(level.id(), level.name()));
    existingPrices.forEach(price -> {
      if (levelNames.containsKey(price.getStoreLevelId())) {
        levelNames.put(price.getStoreLevelId(), price.getStoreLevelName());
      }
    });
    Set<Long> expectedIds = levelNames.keySet();
    if (expectedIds.isEmpty() && (requestedPrices == null || requestedPrices.isEmpty())) {
      return List.of();
    }
    if (requestedPrices == null || requestedPrices.isEmpty()) {
      throw new IllegalArgumentException("请完善全部配件价格");
    }
    Map<Long, List<AccessoryProductPrice>> byVariant = requestedPrices.stream().collect(Collectors.groupingBy(
        item -> normalizedSkuId(item.getSkuId()), LinkedHashMap::new, Collectors.toList()));
    Map<Long, AccessoryMarkupConfiguration> configurations = configurationMapper.selectList(
        Wrappers.<AccessoryMarkupConfiguration>lambdaQuery()).stream()
        .collect(Collectors.toMap(AccessoryMarkupConfiguration::getStoreLevelId, Function.identity()));
    List<AccessoryProductPrice> normalized = new ArrayList<>();
    byVariant.forEach((skuId, prices) -> {
      Set<Long> actualIds = prices.stream().map(AccessoryProductPrice::getStoreLevelId)
          .collect(Collectors.toSet());
      if (partial && (!expectedIds.containsAll(actualIds) || actualIds.size() != prices.size())) {
        throw new IllegalArgumentException("门店级别不存在或同一规格重复提交了该级别的价格");
      }
      if (!partial && (!actualIds.equals(expectedIds) || actualIds.size() != prices.size())) {
        throw new IllegalArgumentException("每个配件规格都必须填写全部门店级别的价格");
      }
      prices.forEach(price -> {
        AccessoryProductPrice existing = existingPrices.stream().filter(item ->
            skuId.equals(item.getSkuId()) && price.getStoreLevelId().equals(item.getStoreLevelId()))
            .findFirst().orElse(null);
        AccessoryProductPrice result = normalize(productId, skuId, price, levelNames);
        if (preserveArchived && existing != null
            && (price.getPriceSource() == null || price.getPriceSource().equals(existing.getPriceSource()))
            && existing.getPriceCoefficient() != null && existing.getPrice() != null
            && result.getPriceCoefficient().compareTo(existing.getPriceCoefficient()) == 0
            && result.getPrice().compareTo(existing.getPrice()) == 0) {
          result = existing;
        } else {
          applySource(result, price, existing, configurations.get(price.getStoreLevelId()));
        }
        // Older requests can omit the source. Validate the actual mode that will be stored.
        if (!CatalogPricing.matchesPrice(price.getCostPrice(), price.getPriceCoefficient(), price.getPrice(),
            result.getPriceSource(), existing == null ? null : existing.getPriceCoefficient(),
            existing == null ? null : existing.getPrice())) {
          throw new FieldValidationException("skus." + skuId + ".markupPrices." + price.getStoreLevelId() + ".price",
              "价格必须等于成本价按价格系数计算后的结果");
        }
        normalized.add(result);
      });
    });
    return normalized;
  }

  private AccessoryProductPrice normalize(Long productId, Long skuId, AccessoryProductPrice price,
      Map<Long, String> levelNames) {
    if (price.getStoreLevelId() == null || !levelNames.containsKey(price.getStoreLevelId())) {
      throw new IllegalArgumentException("配件价格层级不存在");
    }
    BigDecimal coefficient = price.getPriceCoefficient();
    BigDecimal cost = price.getCostPrice();
    BigDecimal value = price.getPrice();
    String field = "skus." + skuId + ".markupPrices." + price.getStoreLevelId() + ".";
    if (coefficient == null || coefficient.signum() < 0) {
      throw FieldValidationException.withHint(field + "priceCoefficient", "价格系数、成本价和价格不能为空且不能小于0", "请输入大于或等于0的价格系数");
    }
    if (cost == null || cost.signum() < 0) {
      throw FieldValidationException.withHint("skus." + skuId + ".costPrice", "价格系数、成本价和价格不能为空且不能小于0", "请输入大于或等于0的成本价");
    }
    if (value == null || value.signum() < 0) {
      throw FieldValidationException.withHint(field + "price", "价格系数、成本价和价格不能为空且不能小于0", "请输入大于或等于0的价格");
    }
    AccessoryProductPrice normalized = new AccessoryProductPrice();
    normalized.setAccessoryProductId(productId);
    normalized.setSkuId(skuId);
    normalized.setVariantLabel(StringUtils.hasText(price.getVariantLabel()) ? price.getVariantLabel().trim() : null);
    normalized.setStoreLevelId(price.getStoreLevelId());
    normalized.setStoreLevelName(levelNames.get(price.getStoreLevelId()));
    normalized.setPriceCoefficient(coefficient.setScale(4, RoundingMode.HALF_UP));
    normalized.setCostPrice(cost.setScale(2, RoundingMode.HALF_UP));
    normalized.setPrice(value.setScale(2, RoundingMode.HALF_UP));
    return normalized;
  }

  private void applySource(AccessoryProductPrice result, AccessoryProductPrice requested,
      AccessoryProductPrice existing, AccessoryMarkupConfiguration configuration) {
    String source = requested.getPriceSource();
    boolean matches = configuration != null && !Boolean.TRUE.equals(configuration.getLegacySeeded())
        && result.getPriceCoefficient().compareTo(configuration.getPriceCoefficient()) == 0;
    if (source != null && !List.of("auto", "manual").contains(source)) {
      throw new IllegalArgumentException("配件价格来源不正确");
    }
    boolean auto = source == null
        ? matches && (existing == null || "auto".equals(existing.getPriceSource())) : "auto".equals(source);
    if (auto && !matches) {
      throw new IllegalArgumentException("跟随配置价格必须使用当前有效系数");
    }
    result.setPriceSource(auto ? "auto" : "manual");
    result.setSourceConfigurationId(auto ? configuration.getId() : null);
  }

  private Long normalizedSkuId(Long value) {
    if (value == null || value <= 0) {
      throw new IllegalArgumentException("SKU ID 不能为空");
    }
    return value;
  }
}

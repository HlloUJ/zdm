package com.zdm.platform.store;

import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;

import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.account.CreatorAwareService;
import com.zdm.platform.common.StoreLevelPricingDirectory;
import com.zdm.platform.security.CurrentIdentityProvider;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StoreLevelService extends CreatorAwareService<StoreLevelMapper, StoreLevel>
    implements StoreLevelPricingDirectory {
  private final PermissionGuard guard;
  private final CurrentIdentityProvider identityProvider;
  private final JdbcTemplate jdbcTemplate;
  private final StoreLevelPricing pricing;

  public StoreLevelService(
      PermissionGuard guard,
      CurrentIdentityProvider identityProvider,
      JdbcTemplate jdbcTemplate,
      StoreLevelPricing pricing) {
    this.guard = guard;
    this.identityProvider = identityProvider;
    this.jdbcTemplate = jdbcTemplate;
    this.pricing = pricing;
  }

  public List<StoreLevel> listEnabled() {
    return enrich(lambdaQuery().eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), StoreLevel::getCreatedByAccountId, identityProvider.require().accountId()).eq(StoreLevel::getStatus, "enabled")
        .orderByAsc(StoreLevel::getSortOrder).orderByAsc(StoreLevel::getId).list());
  }

  public List<StoreLevel> listLevels() {
    return enrich(lambdaQuery().eq(!com.zdm.platform.security.DataScope.isAll(identityProvider.require()), StoreLevel::getCreatedByAccountId, identityProvider.require().accountId()).orderByAsc(StoreLevel::getSortOrder)
        .orderByAsc(StoreLevel::getId).list());
  }

  @Transactional
  public StoreLevel createLevel(StoreLevel level) {
    level.setId(null);
    normalizeAndValidate(level, null);
    level.setStatus("enabled");
    level.setSortOrder(nextSortOrder());
    level.setCreatedByAccountId(identityProvider.require().accountId());
    save(level);
    pricing.save(level, true);
    return level;
  }

  @Transactional
  public StoreLevel updateLevel(Long id, StoreLevel payload) {
    lockLevel(id);
    StoreLevel existing = getById(id);
    if (existing == null) {
      return null;
    }
    payload.setId(id);
    payload.setStatus(existing.getStatus());
    payload.setSortOrder(existing.getSortOrder());
    payload.setCreatedByAccountId(existing.getCreatedByAccountId());
    normalizeAndValidate(payload, id);
    if (payload.coefficients == null || payload.coefficients.isEmpty()
        || !existing.getName().equals(payload.getName())
        || !java.util.Objects.equals(java.util.Objects.toString(existing.getRemark(), ""), java.util.Objects.toString(payload.getRemark(), ""))) {
      guard.requirePermission("admin.tenant.store-level-management.edit");
    }
    updateById(payload);
    pricing.save(payload, false);
    if (!existing.getName().equals(payload.getName())) {
      for (String type : List.of("finished", "accessory", "slab")) {
        jdbcTemplate.update("UPDATE " + type + "_markup_configurations SET name=? WHERE store_level_id=?",
            payload.getName(), id);
      }
    }
    return getById(id);
  }

  @Transactional
  public StoreLevel updateStatus(Long id, String status) {
    lockLevel(id);
    StoreLevel existing = getById(id);
    if (existing == null) {
      return null;
    }
    existing.setStatus(status);
    updateById(existing);
    return getById(id);
  }

  @Transactional
  public List<StoreLevel> reorderLevels(List<Long> orderedIds) {
    List<StoreLevel> levels = com.zdm.platform.security.DataScope.filter(identityProvider.require(), listLevels());
    if (orderedIds == null || orderedIds.size() != levels.size()
        || new HashSet<>(orderedIds).size() != levels.size()) {
      throw new IllegalArgumentException("请提交全部门店级别");
    }
    Map<Long, StoreLevel> levelsById = levels.stream()
        .collect(Collectors.toMap(StoreLevel::getId, Function.identity()));
    if (!levelsById.keySet().equals(new HashSet<>(orderedIds))) {
      throw new IllegalArgumentException("门店级别顺序与当前数据不一致");
    }
    for (int index = 0; index < orderedIds.size(); index += 1) {
      StoreLevel level = levelsById.get(orderedIds.get(index));
      level.setSortOrder(index + 1);
      updateById(level);
      jdbcTemplate.update(
          "UPDATE finished_markup_configurations SET sort_order = ? WHERE store_level_id = ?",
          index + 1,
          level.getId());
      jdbcTemplate.update(
          "UPDATE accessory_markup_configurations SET sort_order = ? WHERE store_level_id = ?",
          index + 1,
          level.getId());
      jdbcTemplate.update(
          "UPDATE slab_markup_configurations SET sort_order = ? WHERE store_level_id = ?",
          index + 1,
          level.getId());
    }
    return listLevels();
  }

  private String lockLevel(Long id) {
    return jdbcTemplate.queryForList("SELECT status FROM store_levels WHERE id=? FOR UPDATE", String.class, id)
        .stream().findFirst().orElse(null);
  }

  @Transactional
  public boolean deleteLevel(Long id) {
    lockLevel(id);
    StoreLevel existing = getById(id);
    if (existing == null) return false;
    guard.requirePermission("admin.tenant.store-level-management.delete");
    requireUnreferenced(id);
    try {
      pricing.remove(existing);
      if (!removeById(id)) throw new OperationBlockedException("门店级别未删除，请刷新后重试");
    } catch (DataIntegrityViolationException exception) {
      throw new IllegalArgumentException("该门店级别仍被业务数据引用，不能删除", exception);
    }
    return true;
  }

  public Map<String, StoreLevelPricing.Impact> preview(Long id, boolean deleting) {
    if (getById(id) == null) throw new IllegalArgumentException("门店级别不存在");
    if (deleting) requireUnreferenced(id);
    return pricing.impact(id, deleting);
  }

  public List<StoreLevel> managementLevels() {
    var levels = listLevels();
    levels.forEach(pricing::describe);
    return levels;
  }

  public boolean previewDisable(Long id) {
    StoreLevel existing = getById(id);
    if (existing == null) {
      throw new IllegalArgumentException("门店级别不存在");
    }
    return true;
  }

  public StoreLevel requireEnabled(Long id) {
    String status = id == null ? null : lockLevel(id);
    StoreLevel level = id == null ? null : getById(id);
    if (level == null || status == null) {
      throw new IllegalArgumentException("门店级别不存在");
    }
    if (!"enabled".equals(status)) {
      throw new IllegalArgumentException("门店级别已停用");
    }
    return level;
  }

  @Override
  public StoreLevelPricingDirectory.Level requireEnabledLevel(Long id) {
    return toPricingLevel(requireEnabled(id));
  }

  @Override
  public StoreLevelPricingDirectory.Level findLevel(Long id) {
    StoreLevel level = id == null ? null : getById(id);
    return level == null ? null : toPricingLevel(level);
  }

  @Override
  public List<StoreLevelPricingDirectory.Level> listEnabledLevels() {
    return listEnabled().stream().map(this::toPricingLevel).toList();
  }

  public List<StoreLevel> listOperationalPricing() {
    return listLevels();
  }

  @Override
  public List<StoreLevelPricingDirectory.Level> listOperationalPricingLevels() {
    return listOperationalPricing().stream().map(this::toPricingLevel).toList();
  }


  private void requireUnreferenced(Long id) {
    var counts = jdbcTemplate.queryForMap("SELECT COUNT(*) AS total, SUM(status='disabled') AS archived FROM stores WHERE store_level_id=?", id);
    long total = ((Number) counts.get("total")).longValue();
    if (total > 0) {
      long archived = ((Number) counts.get("archived")).longValue();
      throw new OperationBlockedException("该门店级别仍有 " + total + " 家门店关联，其中正常经营门店 "
          + (total - archived) + " 家，已归档门店 " + archived + " 家，暂不能删除");
    }
  }

  private int nextSortOrder() {
    StoreLevel last = lambdaQuery().orderByDesc(StoreLevel::getSortOrder).last("LIMIT 1").one();
    return last == null || last.getSortOrder() == null ? 1 : last.getSortOrder() + 1;
  }

  private boolean isPriceConfigured(String table, Long levelId) {
    Integer count = jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM " + table + " WHERE store_level_id = ?",
        Integer.class,
        levelId);
    return count != null && count > 0;
  }

  private boolean isPriceConfigurationEnabled(String table, Long levelId) {
    Integer count = jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM " + table + " WHERE store_level_id = ? AND status = 'enabled'",
        Integer.class,
        levelId);
    return count != null && count > 0;
  }

  private List<StoreLevel> enrich(List<StoreLevel> levels) {
    levels.forEach(level -> {
      boolean finished = isPriceConfigured("finished_markup_configurations", level.getId());
      boolean slab = isPriceConfigured("slab_markup_configurations", level.getId());
      level.setFinishedPriceConfigured(finished);
      level.setSlabPriceConfigured(slab);
      level.setPriceComplete(
          isPriceConfigurationEnabled("accessory_markup_configurations", level.getId())
              && isPriceConfigurationEnabled("finished_markup_configurations", level.getId())
              && isPriceConfigurationEnabled("slab_markup_configurations", level.getId()));
    });
    return levels;
  }

  private StoreLevelPricingDirectory.Level toPricingLevel(StoreLevel level) {
    return new StoreLevelPricingDirectory.Level(level.getId(), level.getName(), level.getSortOrder());
  }

  private void normalizeAndValidate(StoreLevel level, Long excludedId) {
    String name = level.getName().trim();
    level.setName(name);

    var duplicateName = lambdaQuery().eq(StoreLevel::getName, name);
    if (excludedId != null) {
      duplicateName.ne(StoreLevel::getId, excludedId);
    }
    if (duplicateName.count() > 0) {
      throw new FieldValidationException("name", "级别名称已存在");
    }
  }
  @Override
  public StoreLevel getById(java.io.Serializable id) {
    StoreLevel entity = super.getById(id);
    if (entity != null) {
      com.zdm.platform.security.DataScope.requireAccess(
          identityProvider.require(), entity.getCreatedByAccountId());
    }
    return entity;
  }

}

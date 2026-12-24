package com.zdm.platform.store;

import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.common.StoreLevelPricingVisibility;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/** Coefficients belong to the level. Keep existing configuration IDs and price provenance. */
@Component
public class StoreLevelPricing {
  private static final String LEVEL = "admin.tenant.store-level-management.";
  private static final List<String> TYPES = List.of("finished", "accessory", "slab");
  private final JdbcTemplate jdbc;
  private final PermissionGuard guard;
  private final StoreLevelPricingVisibility visibility;

  public StoreLevelPricing(JdbcTemplate jdbc, PermissionGuard guard, StoreLevelPricingVisibility visibility) {
    this.jdbc = jdbc;
    this.guard = guard;
    this.visibility = visibility;
  }

  private record Config(Long creator, BigDecimal coefficient) {}
  public record Impact(long automatic, long manual, long total, long missing) {}

  private Config config(String type, Long id) {
    return jdbc.query("SELECT created_by_account_id,price_coefficient FROM "
        + type + "_markup_configurations WHERE store_level_id=?", (rs, row) ->
        new Config(rs.getObject(1, Long.class), rs.getBigDecimal(2)), id).stream().findFirst().orElse(null);
  }

  private static String prices(String type) {
    return type.equals("slab") ? "slab_prices" : type + "_product_prices";
  }

  private void platform() {
    var actor = guard.identity();
    if (actor.tenantId() != null || actor.storeId() != null) throw new AccessDeniedException("仅供应链端可以维护加价配置");
  }

  public void describe(StoreLevel level) {
    level.storeCount = jdbc.queryForObject("SELECT COUNT(*) FROM stores WHERE store_level_id=?", Long.class, level.getId());
    if (!"supply-chain".equals(guard.identity().clientCode())) return;
    for (String type : TYPES) {
      var config = config(type, level.getId());
      if (config != null && !DataScope.canAccess(guard.identity(), config.creator())) continue;
      // A visible, unconfigured type has a null value. Out-of-scope types stay absent.
      level.coefficients.put(type, config == null ? null : config.coefficient());
    }
  }

  public Map<String, Impact> deletionImpact(Long id) {
    platform();
    Map<String, Impact> result = new LinkedHashMap<>();
    for (String type : TYPES) {
      String activeVariant = type.equals("slab") ? "" :
          " JOIN " + type + "_product_variants v ON v.id=p.sku_id AND v." + type
              + "_product_id=p." + type + "_product_id AND v.spec_deleted=FALSE";
      var current = config(type, id);
      if (current != null) DataScope.requireAccess(guard.identity(), current.creator());
      result.put(type, jdbc.queryForObject("SELECT SUM(p.price_source='auto'),SUM(p.price_source='manual'),COUNT(*) FROM "
          + prices(type) + " p" + activeVariant + " WHERE p.store_level_id=?",
          (rs, row) -> new Impact(rs.getLong(1), rs.getLong(2), rs.getLong(3), 0L), id));
    }
    return result;
  }

  public void save(StoreLevel level, boolean creating) {
    if (!"supply-chain".equals(guard.identity().clientCode()) || creating) {
      throw new AccessDeniedException("价格系数由供应链维护");
    }
    guard.requirePermission("supply-chain.product-pricing.store-level-coefficient.edit");
    var input = level.coefficients;
    if (input == null || !TYPES.containsAll(input.keySet())) throw new IllegalArgumentException("价格系数不正确");
    for (String type : TYPES) {
      Long id = level.getId();
      var current = config(type, id);
      if (!input.containsKey(type)) {
        // An omitted historical configuration must never be enabled by a different commodity edit.
        continue;
      }
      BigDecimal value = input.get(type);
      if (value == null || value.signum() < 0 || value.stripTrailingZeros().scale() > 2 || value.compareTo(BigDecimal.valueOf(1000)) >= 0) {
        throw new FieldValidationException(type, "请输入正确的价格系数");
      }
      if (current == null) {
        jdbc.update("INSERT INTO " + type + "_markup_configurations "
            + "(store_level_id,name,price_coefficient,sort_order,status,legacy_seeded,created_by_account_id) "
            + "VALUES (?,?,?,?,'enabled',FALSE,?)", id, level.getName(), value, level.getSortOrder(), guard.identity().accountId());
      } else {
        DataScope.requireAccess(guard.identity(), current.creator());
        var previous = level.previousCoefficients == null ? null : level.previousCoefficients.get(type);
        if (previous == null || previous.compareTo(current.coefficient()) != 0)
          throw new OperationBlockedException("价格配置已变更，请刷新后重试");
        if (value.compareTo(current.coefficient()) == 0) continue;
        jdbc.update("UPDATE " + type + "_markup_configurations SET price_coefficient=?,legacy_seeded=FALSE "
            + "WHERE store_level_id=?", value, id);
      }
      visibility.refresh(id, type);
    }
  }

  void created(StoreLevel level) {
    visibility.created(level.getId(), level.getName());
  }

  public void remove(StoreLevel level) {
    deletionImpact(level.getId());
    visibility.removing(level.getId(), level.getName());
    for (String type : TYPES) {
      jdbc.update("DELETE FROM " + prices(type) + " WHERE store_level_id=?", level.getId());
      jdbc.update("DELETE FROM " + type + "_markup_configurations WHERE store_level_id=?", level.getId());
    }
  }
}

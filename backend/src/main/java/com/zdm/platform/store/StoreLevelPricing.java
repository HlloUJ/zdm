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
  private static final String PREFIX = "admin.product-data-center.markup-configuration.";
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
    if (actor.tenantId() != null || actor.storeId() != null) throw new AccessDeniedException("仅运营管理平台可以维护加价配置");
  }

  private static String priceSource(String type) {
    return type.equals("slab")
        ? "slab_inventory i LEFT JOIN slab_prices p ON p.slab_id=i.id AND p.store_level_id=? "
            + "WHERE i.operations_deleted=FALSE AND i.cost_price IS NOT NULL"
        : type + "_product_guide_prices g JOIN " + type + "_products i ON i.id=g." + type + "_product_id "
            + "LEFT JOIN " + prices(type) + " p ON p." + type + "_product_id=i.id AND p.sku_id=g.sku_id AND p.store_level_id=? "
            + "WHERE i.operations_deleted=FALSE AND g.cost_price>=0";
  }

  public void describe(StoreLevel level) {
    level.storeCount = jdbc.queryForObject("SELECT COUNT(*) FROM stores WHERE store_level_id=?", Long.class, level.getId());
    for (String type : TYPES) {
      if (!guard.hasPermission(PREFIX + type + ".view")) continue;
      var config = config(type, level.getId());
      if (config != null && !DataScope.canAccess(guard.identity(), config.creator())) continue;
      // A visible, unconfigured type has a null value. Out-of-scope types stay absent.
      level.coefficients.put(type, config == null ? null : config.coefficient());
    }
  }

  public Map<String, Impact> impact(Long id, boolean deleting) {
    platform();
    Map<String, Impact> result = new LinkedHashMap<>();
    for (String type : TYPES) {
      if (deleting) guard.requirePermission(PREFIX + type + ".delete");
      else if (!guard.hasPermission(PREFIX + type + ".view")) continue;
      var current = config(type, id);
      if (current != null) {
        if (deleting) DataScope.requireAccess(guard.identity(), current.creator());
        else if (!DataScope.canAccess(guard.identity(), current.creator())) continue;
      }
      long missing = deleting ? 0L : jdbc.queryForObject("SELECT COUNT(*) FROM " + priceSource(type)
          + " AND p.id IS NULL", Long.class, id);
      String scope = deleting ? "" : type.equals("slab")
          ? " JOIN slab_inventory i ON i.id=p.slab_id AND i.operations_deleted=FALSE"
          : " JOIN " + type + "_products i ON i.id=p." + type + "_product_id AND i.operations_deleted=FALSE";
      result.put(type, jdbc.queryForObject("SELECT SUM(p.price_source='auto'),SUM(p.price_source='manual'),COUNT(*) FROM "
          + prices(type) + " p" + scope + " WHERE p.store_level_id=?",
          (rs, row) -> new Impact(rs.getLong(1), rs.getLong(2), rs.getLong(3), missing), id));
    }
    return result;
  }

  public void save(StoreLevel level, boolean creating) {
    platform();
    var input = level.coefficients;
    if (input == null || !TYPES.containsAll(input.keySet())) throw new IllegalArgumentException("价格系数不正确");
    if (creating) guard.requirePermission(LEVEL + "create");
    // A metadata-only edit must not write prices.
    if (!creating && input.isEmpty()) return;
    for (String type : TYPES) {
      Long id = level.getId();
      var current = creating ? null : config(type, id);
      if (!creating && !input.containsKey(type)) {
        // An omitted historical configuration must never be enabled by a different commodity edit.
        continue;
      }
      guard.requirePermission(PREFIX + type + ".view");
      guard.requirePermission(PREFIX + type + (current == null ? ".create" : ".edit"));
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
        jdbc.update("UPDATE " + type + "_markup_configurations SET price_coefficient=?,status='enabled',legacy_seeded=FALSE "
            + "WHERE store_level_id=?", value, id);
      }
      if (!creating) visibility.refresh(id, type);
    }
    if (creating) visibility.created(level.getId(), level.getName());
  }

  public void remove(StoreLevel level) {
    impact(level.getId(), true);
    visibility.removing(level.getId(), level.getName());
    for (String type : TYPES) {
      jdbc.update("DELETE FROM " + prices(type) + " WHERE store_level_id=?", level.getId());
      jdbc.update("DELETE FROM " + type + "_markup_configurations WHERE store_level_id=?", level.getId());
    }
  }
}

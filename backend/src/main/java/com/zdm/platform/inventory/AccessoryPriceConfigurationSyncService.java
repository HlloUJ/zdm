package com.zdm.platform.inventory;

import com.zdm.platform.common.StoreLevelPriceSynchronizer;
import com.zdm.platform.common.StoreLevelPricingDirectory.Level;
import com.zdm.platform.inventory.CatalogSpecChanges.Kind;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AccessoryPriceConfigurationSyncService implements StoreLevelPriceSynchronizer {
  private final JdbcTemplate jdbc;
  private final VariantPriceTierLogs logs;
  private static final Kind KIND = Kind.ACCESSORY;

  public AccessoryPriceConfigurationSyncService(JdbcTemplate jdbc, VariantPriceTierLogs logs) {
    this.jdbc = jdbc;
    this.logs = logs;
  }

  @Override
  public void pricingLevelAdded(Long levelId, String name, boolean restored) {
    if (restored) syncLevel(levelId, true);
    logs.added(KIND, levelId, name);
  }

  @Override
  public void pricingLevelRemoved(Long levelId, String name, List<Level> columns) {
    logs.removed(KIND, levelId, name, columns);
  }

  @Override
  @Transactional
  public void syncEnabledStoreLevel(Long levelId) {
    syncLevel(levelId, false);
  }

  private void syncLevel(Long levelId, boolean restored) {
    var configurations = jdbc.query("""
        SELECT configuration.id, configuration.price_coefficient, level.name
        FROM accessory_markup_configurations configuration
        INNER JOIN store_levels level ON level.id = configuration.store_level_id
        WHERE level.id = ? AND (level.status = 'enabled'
          OR EXISTS (SELECT 1 FROM stores store WHERE store.store_level_id = level.id))
          AND configuration.status = 'enabled' AND configuration.legacy_seeded = FALSE
          AND configuration.price_coefficient >= 0
        FOR UPDATE
        """, (result, row) -> {
          var configuration = new AccessoryMarkupConfiguration();
          configuration.setId(result.getLong("id"));
          configuration.setPriceCoefficient(result.getBigDecimal("price_coefficient"));
          configuration.setStoreLevelId(levelId);
          configuration.setName(result.getString("name"));
          configuration.setStatus("enabled");
          return configuration;
        }, levelId);
    for (var configuration : configurations) {
      if (restored) writePrices(configuration);
      else refreshAutoPrices(configuration);
    }
  }

  public long countAutoReferences(Long id) {
    Long count = jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_prices "
        + "WHERE source_configuration_id = ? AND price_source = 'auto'", Long.class, id);
    return count == null ? 0 : count;
  }

  @Transactional
  public void refreshAutoPrices(AccessoryMarkupConfiguration configuration) {
    if (!"enabled".equals(configuration.getStatus())) return;
    logs.sync(KIND, configuration.getStoreLevelId(), configuration.getName(), () -> writePrices(configuration));
  }

  private void writePrices(AccessoryMarkupConfiguration configuration) {
    jdbc.update("""
        UPDATE accessory_product_prices price
        INNER JOIN accessory_products inventory ON inventory.id = price.accessory_product_id
        INNER JOIN store_levels level ON level.id = price.store_level_id
        SET price.price_coefficient = ?, price.price = ROUND(price.cost_price * ?, 2)
        WHERE price.source_configuration_id = ? AND price.price_source = 'auto'
          AND inventory.operations_deleted = FALSE
          AND (level.status = 'enabled'
            OR EXISTS (SELECT 1 FROM stores store WHERE store.store_level_id = level.id))
          AND price.cost_price >= 0
        """, configuration.getPriceCoefficient(), configuration.getPriceCoefficient(), configuration.getId());
    insertMissing(configuration);
  }

  @Transactional
  public void backfillMissingPrices(AccessoryMarkupConfiguration configuration) {
    if (!"enabled".equals(configuration.getStatus())) return;
    logs.sync(KIND, configuration.getStoreLevelId(), configuration.getName(), () -> insertMissing(configuration));
  }

  private void insertMissing(AccessoryMarkupConfiguration configuration) {
    jdbc.update("""
        INSERT INTO accessory_product_prices
          (accessory_product_id, sku_id, variant_label, store_level_id, store_level_name,
           price_coefficient, cost_price, price, price_source, source_configuration_id)
        SELECT guide.accessory_product_id, guide.sku_id, guide.variant_label,
               configuration.store_level_id, level.name, configuration.price_coefficient,
               guide.cost_price, ROUND(guide.cost_price * configuration.price_coefficient, 2),
               'auto', configuration.id
        FROM accessory_product_guide_prices guide
        INNER JOIN accessory_products inventory ON inventory.id = guide.accessory_product_id
        INNER JOIN accessory_markup_configurations configuration ON configuration.id = ?
        INNER JOIN store_levels level ON level.id = configuration.store_level_id
        LEFT JOIN accessory_product_prices price ON price.accessory_product_id = guide.accessory_product_id
          AND price.sku_id = guide.sku_id AND price.store_level_id = configuration.store_level_id
        WHERE price.id IS NULL AND guide.cost_price >= 0
          AND inventory.operations_deleted = FALSE
          AND (level.status = 'enabled'
            OR EXISTS (SELECT 1 FROM stores store WHERE store.store_level_id = level.id))
          AND configuration.status = 'enabled'
          AND configuration.legacy_seeded = FALSE
        """, configuration.getId());
  }
}

package com.zdm.platform.inventory;

import com.zdm.platform.common.StoreLevelPriceSynchronizer;
import com.zdm.platform.common.StoreLevelPricingDirectory.Level;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SlabPriceConfigurationSyncService implements StoreLevelPriceSynchronizer {
  private final JdbcTemplate jdbcTemplate;

  private final SlabOperationLogService logs;

  public SlabPriceConfigurationSyncService(JdbcTemplate jdbcTemplate, SlabOperationLogService logs) {
    this.jdbcTemplate = jdbcTemplate;
    this.logs = logs;
  }

  @Override
  public String commodity() { return "slab"; }

  @Override
  @Transactional
  public void syncEnabledStoreLevel(Long levelId) {
    syncLevel(levelId, false);
  }

  @Override
  public void pricingLevelAdded(Long levelId, String name, boolean restored) {
    syncLevel(levelId, true);
    var rows = snapshots(levelId, name);
    var columns = jdbcTemplate.query("SELECT id,name,sort_order FROM store_levels ORDER BY sort_order,id",
        (rs, i) -> new Level(rs.getLong(1), rs.getString(2), rs.getInt(3)));
    for (int offset = 0; offset < rows.size(); offset += 500) {
      recordAdditions(levelId, columns, rows.subList(offset, Math.min(offset + 500, rows.size())));
    }
  }

  private void recordAdditions(Long levelId, List<Level> columns, List<Snapshot> batch) {
    Map<Long, Map<Long, Map<String, Object>>> saved = new LinkedHashMap<>();
    jdbcTemplate.query("""
        SELECT slab_id,store_level_id,price_coefficient,price,price_source FROM slab_prices
        WHERE slab_id BETWEEN ? AND ? AND store_level_id<>?
        """, rs -> {
          var tier = new LinkedHashMap<String, Object>();
          tier.put("priceCoefficient", rs.getBigDecimal("price_coefficient"));
          tier.put("price", rs.getBigDecimal("price"));
          tier.put("priceSource", rs.getString("price_source"));
          saved.computeIfAbsent(rs.getLong("slab_id"), key -> new LinkedHashMap<>())
              .put(rs.getLong("store_level_id"), tier);
        }, batch.getFirst().slab().getId(), batch.getLast().slab().getId(), levelId);
    for (var row : batch) {
      var slab = row.slab();
      var prices = saved.getOrDefault(slab.getId(), Map.of());
      var tiers = columns.stream().map(column -> {
        if (levelId.equals(column.id())) return row.tier();
        var tier = prices.getOrDefault(column.id(), new LinkedHashMap<>());
        tier.put("storeLevelId", column.id());
        tier.put("storeLevelName", column.name());
        return tier;
      }).toList();
      var snapshot = new LinkedHashMap<String, Object>();
      snapshot.put("costPrice", slab.getCostPrice());
      snapshot.put("guidePrice", slab.getGuidePrice());
      snapshot.put("guidePriceCoefficient", slab.getGuidePriceCoefficient());
      snapshot.put("tiers", tiers);
      logs.record(slab, "PRICE_UPDATE", slab.getStatus(), slab.getStatus(), null, null, "MANUAL",
          Map.of("价格层级", Map.of("before", List.of(), "after", List.of(row.tier())),
              "新增级别价格快照", Map.of("after", snapshot)));
    }
  }

  @Override
  public void pricingLevelRemoved(Long levelId, String name, List<Level> columns) {
    for (var row : snapshots(levelId, name)) {
      record(row.slab(), List.of(row.tier()), List.of());
    }
  }

  private void syncLevel(Long levelId, boolean restored) {
    var configurations = jdbcTemplate.query("""
        SELECT configuration.id, configuration.price_coefficient, level.name
        FROM slab_markup_configurations configuration
        INNER JOIN store_levels level ON level.id = configuration.store_level_id
        WHERE level.id = ?
          AND configuration.status = 'enabled' AND configuration.legacy_seeded = FALSE
          AND configuration.price_coefficient >= 0
        FOR UPDATE
        """, (result, row) -> {
          var configuration = new SlabMarkupConfiguration();
          configuration.setId(result.getLong("id"));
          configuration.setPriceCoefficient(result.getBigDecimal("price_coefficient"));
          configuration.setStoreLevelId(levelId);
          configuration.setName(result.getString("name"));
          configuration.setStatus("enabled");
          return configuration;
        }, levelId);
    for (var configuration : configurations) {
      if (restored) writePrices(configuration);
      else syncPrices(configuration);
    }
  }

  public long countAutoReferences(Long configurationId) {
    Long count = jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM slab_prices WHERE source_configuration_id = ? AND price_source = 'auto'",
        Long.class,
        configurationId);
    return count == null ? 0L : count;
  }

  public long countManualPrices(Long storeLevelId) {
    Long count = jdbcTemplate.queryForObject(
        "SELECT COUNT(*) FROM slab_prices WHERE store_level_id = ? AND price_source = 'manual'",
        Long.class,
        storeLevelId);
    return count == null ? 0L : count;
  }

  private record Snapshot(SlabInventory slab, Map<String, Object> tier) {}

  // Missing prices are visible as empty auto tiers. They must not become database
  // references until a coefficient and cost actually exist.
  private List<Snapshot> snapshots(Long levelId, String name) {
    return jdbcTemplate.query("""
        SELECT s.id, s.name, s.serial_no, s.status, s.publisher_type, s.created_by_account_id,
               s.cost_price, s.guide_price, s.guide_price_coefficient,
               p.price_coefficient, p.price, COALESCE(p.price_source, 'auto') AS price_source
        FROM slab_inventory s
        LEFT JOIN slab_prices p ON p.slab_id = s.id AND p.store_level_id = ?
        WHERE s.operations_deleted = FALSE
        ORDER BY s.id FOR UPDATE
        """, (rs, index) -> {
          var slab = new SlabInventory();
          slab.setId(rs.getLong("id"));
          slab.setName(rs.getString("name"));
          slab.setCostPrice(rs.getBigDecimal("cost_price"));
          slab.setGuidePrice(rs.getBigDecimal("guide_price"));
          slab.setGuidePriceCoefficient(rs.getBigDecimal("guide_price_coefficient"));
          slab.setSerialNo(rs.getString("serial_no"));
          slab.setStatus(rs.getString("status"));
          slab.setPublisherType(rs.getString("publisher_type"));
          slab.setCreatedByAccountId(rs.getObject("created_by_account_id", Long.class));
          Map<String, Object> tier = new LinkedHashMap<>();
          tier.put("storeLevelId", levelId);
          tier.put("storeLevelName", name);
          tier.put("priceCoefficient", rs.getBigDecimal("price_coefficient"));
          tier.put("price", rs.getBigDecimal("price"));
          tier.put("priceSource", rs.getString("price_source"));
          return new Snapshot(slab, tier);
        }, levelId);
  }

  private void record(SlabInventory slab, List<?> before, List<?> after) {
    logs.record(slab, "PRICE_UPDATE", slab.getStatus(), slab.getStatus(), null, null, "MANUAL",
        Map.of("价格层级", Map.of("before", before, "after", after)));
  }

  @Transactional
  public void syncPrices(SlabMarkupConfiguration configuration) {
    if (!"enabled".equals(configuration.getStatus())) return;
    Long id = configuration.getStoreLevelId();
    String name = configuration.getName();
    Map<Long, Map<String, Object>> before = new LinkedHashMap<>();
    for (var row : snapshots(id, name)) before.put(row.slab().getId(), row.tier());
    writePrices(configuration);
    for (var row : snapshots(id, name)) {
      var previous = before.get(row.slab().getId());
      if (previous != null && !SlabLogChanges.same(previous, row.tier())) {
        record(row.slab(), List.of(previous), List.of(row.tier()));
      }
    }
  }

  private void writePrices(SlabMarkupConfiguration configuration) {
    refreshAutoPrices(configuration);
    jdbcTemplate.update(
        """
        INSERT INTO slab_prices
          (slab_id, store_level_id, store_level_name, price_coefficient, cost_price, price,
           price_source, source_configuration_id)
        SELECT inventory.id, configuration.store_level_id, level.name,
               configuration.price_coefficient, inventory.cost_price,
               ROUND(inventory.cost_price * configuration.price_coefficient, 2),
               'auto', configuration.id
        FROM slab_inventory inventory
        INNER JOIN slab_markup_configurations configuration ON configuration.id = ?
        INNER JOIN store_levels level ON level.id = configuration.store_level_id
        LEFT JOIN slab_prices price
          ON price.slab_id = inventory.id AND price.store_level_id = configuration.store_level_id
        WHERE inventory.cost_price IS NOT NULL AND price.id IS NULL
          AND inventory.operations_deleted = FALSE
          AND configuration.status = 'enabled'
        """,
        configuration.getId());
  }

  private void refreshAutoPrices(SlabMarkupConfiguration configuration) {
    jdbcTemplate.update(
        """
        UPDATE slab_prices price
        INNER JOIN slab_inventory inventory ON inventory.id = price.slab_id
        INNER JOIN store_levels level ON level.id = price.store_level_id
        SET price.store_level_name = level.name,
            price.price_coefficient = ?,
            price.cost_price = inventory.cost_price,
            price.price = ROUND(inventory.cost_price * ?, 2)
        WHERE price.source_configuration_id = ?
          AND price.price_source = 'auto'
          AND inventory.cost_price IS NOT NULL
          AND inventory.operations_deleted = FALSE
        """,
        configuration.getPriceCoefficient(),
        configuration.getPriceCoefficient(),
        configuration.getId());
  }

  public List<Long> listAutoReferencedSlabIds(Long configurationId) {
    return jdbcTemplate.queryForList(
        "SELECT slab_id FROM slab_prices WHERE source_configuration_id = ? AND price_source = 'auto'",
        Long.class,
        configurationId);
  }
}

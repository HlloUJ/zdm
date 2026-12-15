package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.common.BaseEntity;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.store.StoreLevel;
import com.zdm.platform.store.StoreLevelService;
import com.zdm.platform.store.StoreService;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class PriceConfigurationSyncScopeTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("price_sync_scope").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private StoreLevelService levels;
  @Autowired private StoreService stores;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ObjectMapper json;
  @Autowired private FinishedMarkupConfigurationService finished;
  @Autowired private AccessoryMarkupConfigurationService accessory;
  @Autowired private SlabMarkupConfigurationService slab;
  @Autowired private FinishedPriceConfigurationSyncService finishedSync;
  @Autowired private AccessoryPriceConfigurationSyncService accessorySync;
  @Autowired private SlabPriceConfigurationSyncService slabSync;
  @AfterEach void clear() { SecurityContextHolder.clearContext(); }

  private void admin() {
    var identity = new CurrentIdentity(1L, 1L, 1L, 1L, "admin", null, null, "同步范围测试", "all",
        List.of("OPERATOR"), List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  private List<String> logs(long slabId) {
    return jdbc.queryForList("""
        SELECT change_details FROM slab_operation_logs
        WHERE slab_id=? AND operation_type='PRICE_UPDATE' AND operator_name='同步范围测试'
          AND business_client_code='admin' AND operated_at IS NOT NULL ORDER BY id
        """, String.class, slabId);
  }

  @Test
  void newTierFollowsThenLogsOnlyActualPricesAndVisibilityChanges() throws Exception {
    admin();
    product("slab", 99781, "warehouse", false);
    product("slab", 99782, "selling", false);
    product("slab", 99783, "recycle", true);
    jdbc.update("UPDATE slab_inventory SET cost_price=450 WHERE id=99781");
    var level = new StoreLevel();
    level.setName("华中联动测试");
    Long id = levels.createLevel(level).getId();
    assertThat(logs(99781)).hasSize(1);
    var addition = json.readTree(logs(99781).getFirst()).path("价格层级");
    assertThat(addition.path("before").size()).isZero();
    assertThat(addition.at("/after/0/priceSource").asText()).isEqualTo("auto");
    assertThat(addition.at("/after/0/price").isNull()).isTrue();
    assertThat(jdbc.queryForList("SELECT id FROM slab_prices WHERE store_level_id=?", id)).isEmpty();

    var configuration = new SlabMarkupConfiguration();
    configuration.setStoreLevelId(id);
    configuration.setPriceCoefficient(new BigDecimal("1.80"));
    Long configId = slab.createConfiguration(configuration).getId();
    assertThat(jdbc.queryForObject("""
        SELECT price FROM slab_prices WHERE slab_id=99781 AND store_level_id=?
          AND price_source='auto' AND source_configuration_id=?
        """, BigDecimal.class, id, configId)).isEqualByComparingTo("810.00");
    update("slab", configId, "2.0001");
    update("slab", configId, "2.0001");
    assertThat(logs(99781)).hasSize(3);
    assertThat(logs(99782)).hasSize(3);
    assertThat(logs(99783)).isEmpty();
    var first = json.readTree(logs(99781).get(1)).path("价格层级");
    assertThat(first.at("/before/0/priceCoefficient").isNull()).isTrue();
    assertThat(first.at("/after/0/price").decimalValue()).isEqualByComparingTo("810");
    var change = json.readTree(logs(99781).get(2)).path("价格层级");
    assertThat(change.at("/before/0/priceCoefficient").decimalValue()).isEqualByComparingTo("1.8");
    assertThat(change.at("/after/0/priceCoefficient").decimalValue()).isEqualByComparingTo("2.0001");
    assertThat(change.at("/after/0/price").decimalValue()).isEqualByComparingTo("900.05");

    levels.updateStatus(id, "disabled");
    levels.updateStatus(id, "disabled");
    update("slab", configId, "3");
    assertThat(logs(99781)).hasSize(4);
    var removal = json.readTree(logs(99781).getLast()).path("价格层级");
    assertThat(removal.at("/before/0/storeLevelName").asText()).isEqualTo("华中联动测试");
    assertThat(removal.at("/before/0/price").decimalValue()).isEqualByComparingTo("900.05");
    assertThat(removal.path("after").size()).isZero();
    levels.updateStatus(id, "enabled");
    assertThat(logs(99781)).hasSize(5);
    assertThat(json.readTree(logs(99781).getLast()).at("/价格层级/after/0/price").decimalValue())
        .isEqualByComparingTo("1350");
  }

  @Test
  void disabledTierLeavesOnlyWhenTheLastStoreMovesAndDeletionDoesNotLogTwice() {
    admin();
    product("slab", 99781, "warehouse", false);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99770,'旧级别',1,'enabled'),(99771,'新级别',2,'enabled')");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99790,1,'联动门店','cityPartner',99770,'enabled')");
    levels.updateStatus(99770L, "disabled");
    assertThat(logs(99781)).isEmpty();
    stores.updateLevel(99790L, 99771L);
    assertThat(logs(99781)).hasSize(1);
    assertThat(levels.deleteLevel(99770L)).isTrue();
    assertThat(logs(99781)).hasSize(1);
    var level = new StoreLevel();
    level.setName("临时级别");
    assertThat(levels.deleteLevel(levels.createLevel(level).getId())).isTrue();
    assertThat(logs(99781)).hasSize(3);
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void variantTiersLogOncePerProductAndOnlyIncludeAffectedSkus(String kind) throws Exception {
    admin();
    product(kind, 99781, "warehouse", false);
    product(kind, 99782, "selling", false);
    product(kind, 99783, "recycle", true);
    jdbc.update("INSERT INTO " + kind + "_product_variants (id," + key(kind)
        + ",variant_label,stock,cost_price) VALUES (99791,99781,'规格二',2,12.34)");
    jdbc.update("INSERT INTO " + kind + "_product_guide_prices (" + key(kind)
        + ",sku_id,variant_label,price_coefficient,cost_price,price) VALUES (99781,99791,'规格二',3,12.34,37.02)");
    var level = new StoreLevel();
    level.setName("分规格联动测试");
    long id = levels.createLevel(level).getId();
    assertThat(variantLogs(kind, 99781)).hasSize(1);
    var added = json.readTree(variantLogs(kind, 99781).getFirst()).path("层级价格");
    assertThat(added.path("before").size()).isZero();
    assertThat(added.path("after").size()).isEqualTo(2);
    assertThat(added.at("/after/0/priceSource").asText()).isEqualTo("auto");
    assertThat(added.at("/after/0/price").isNull()).isTrue();
    assertThat(jdbc.queryForList("SELECT id FROM " + prices(kind) + " WHERE store_level_id=?", id)).isEmpty();

    long configuration = create(kind, id).getId();
    var first = json.readTree(variantLogs(kind, 99781).getLast()).path("层级价格");
    assertThat(first.path("after").size()).isEqualTo(2);
    assertThat(first.at("/before/0/priceCoefficient").isNull()).isTrue();
    jdbc.update("UPDATE " + prices(kind) + " SET price_source='manual',source_configuration_id=NULL"
        + " WHERE sku_id=99781 AND store_level_id=?", id);
    update(kind, configuration, "1.8");
    update(kind, configuration, "1.8");
    assertThat(variantLogs(kind, 99781)).hasSize(3);
    assertThat(variantLogs(kind, 99782)).hasSize(3);
    assertThat(variantLogs(kind, 99783)).isEmpty();
    var changed = json.readTree(variantLogs(kind, 99781).getLast()).path("层级价格");
    assertThat(changed.path("after").size()).isEqualTo(1);
    assertThat(changed.at("/after/0/skuId").asLong()).isEqualTo(99791L);
    assertThat(changed.at("/before/0/price").decimalValue()).isEqualByComparingTo("24.68");
    assertThat(changed.at("/after/0/price").decimalValue()).isEqualByComparingTo("22.21");
    assertThat(jdbc.queryForList("SELECT price FROM " + prices(kind) + " WHERE " + key(kind)
        + "=99781 AND store_level_id=? ORDER BY sku_id", BigDecimal.class, id))
        .containsExactly(new BigDecimal("20.00"), new BigDecimal("22.21"));

    levels.updateStatus(id, "disabled");
    var removed = json.readTree(variantLogs(kind, 99781).getLast()).path("层级价格");
    var previous = java.util.stream.StreamSupport.stream(removed.path("before").spliterator(), false).toList();
    var remaining = java.util.stream.StreamSupport.stream(removed.path("after").spliterator(), false).toList();
    var removedPrices = previous.stream().filter(row -> row.path("storeLevelId").asLong() == id).toList();
    assertThat(removedPrices).hasSize(2);
    assertThat(removedPrices).extracting(row -> row.path("priceSource").asText()).containsExactly("manual", "auto");
    assertThat(remaining).containsExactlyElementsOf(previous.stream().filter(row -> !removedPrices.contains(row)).toList());
    assertThat(remaining).noneMatch(row -> row.path("storeLevelId").asLong() == id);
    update(kind, configuration, "2.5");
    levels.updateStatus(id, "enabled");
    assertThat(variantLogs(kind, 99781)).hasSize(5);
    assertThat(jdbc.queryForList("SELECT price FROM " + prices(kind) + " WHERE " + key(kind)
        + "=99781 AND store_level_id=? ORDER BY sku_id", BigDecimal.class, id))
        .containsExactly(new BigDecimal("20.00"), new BigDecimal("30.85"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory", "slab"})
  void deletingAnEmptyTierRecordsItsOriginalPositionAndName(String kind) throws Exception {
    admin();
    product(kind, 99781, "warehouse", false);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99770,'原有级别',500,'enabled')");
    price(kind, 99781, "manual");
    var level = new StoreLevel();
    level.setName("待移除级别");
    long id = levels.createLevel(level).getId();
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99772,'后一列',600,'enabled')");
    jdbc.update("UPDATE store_levels SET sort_order=550 WHERE id=?", id);
    assertThat(levels.deleteLevel(id)).isTrue();
    assertThat(jdbc.queryForList("SELECT operation_summary FROM " + kind + "_operation_logs WHERE "
        + ("slab".equals(kind) ? "slab_id" : "product_id")
        + "=? AND operator_name='同步范围测试' ORDER BY id", String.class, 99781))
        .containsExactly("新增价格层级「待移除级别」", "移除价格层级「待移除级别」");
    var log = json.readTree(("slab".equals(kind) ? logs(99781) : variantLogs(kind, 99781)).getLast());
    var change = log.path("slab".equals(kind) ? "价格层级" : "层级价格");
    var before = change.path("before");
    int index = 0;
    while (index < before.size() && before.get(index).path("storeLevelId").asLong() != id) index++;
    assertThat(index).isLessThan(before.size());
    assertThat(before.get(index).path("storeLevelName").asText()).isEqualTo("待移除级别");
    assertThat(before.get(index).path("price").isNull()).isTrue();
    assertThat(before.get(index).path("priceCoefficient").isNull()).isTrue();
    assertThat(before.get(index).path("priceSource").asText()).isEqualTo("auto");
    if (!"slab".equals(kind)) {
      assertThat(before.get(index - 1).path("storeLevelName").asText()).isEqualTo("原有级别");
      assertThat(before.get(index - 1).path("price").decimalValue()).isEqualByComparingTo("20");
      assertThat(before.get(index + 1).path("storeLevelName").asText()).isEqualTo("后一列");
      assertThat(change.path("after").get(index)).isEqualTo(before.get(index + 1));
      assertThat(log.at("/指导价/before/0/price").decimalValue()).isEqualByComparingTo("30");
    }
  }

  private List<String> variantLogs(String kind, long product) {
    return jdbc.queryForList("SELECT change_details FROM " + kind + "_operation_logs"
        + " WHERE product_id=? AND operation_type='PRICE_UPDATE' AND operator_name='同步范围测试'"
        + " AND business_client_code='admin' AND operated_at IS NOT NULL ORDER BY id", String.class, product);
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory", "slab"})
  void allConfigurationPathsSkipDeletedProductsAndKeepReferenceProtection(String kind) {
    admin();
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99770,'同步范围级别',1,'enabled')");
    product(kind, 99781, "warehouse", false);
    product(kind, 99782, "selling", false);
    product(kind, 99783, "recycle", true);
    product(kind, 99784, "warehouse", false);
    product(kind, 99785, "warehouse", false);
    price(kind, 99785, "manual");
    BaseEntity created = create(kind, 99770L);
    assertThat(json.valueToTree(created).has("synchronizedPriceCount")).isFalse();
    long configurationId = created.getId();
    amount(kind, 99781, "20");
    amount(kind, 99782, "20");
    amount(kind, 99784, "20");
    amount(kind, 99785, "20");
    missing(kind, 99783);
    jdbc.update("UPDATE " + products(kind) + " SET operations_deleted=TRUE WHERE id=99784");
    update(kind, configurationId, "3");
    amount(kind, 99781, "30");
    amount(kind, 99782, "30");
    amount(kind, 99784, "20");
    amount(kind, 99785, "20");
    missing(kind, 99783);
    jdbc.update("UPDATE " + kind + "_markup_configurations SET price_coefficient=4 WHERE id=?", configurationId);
    switch (kind) {
      case "finished" -> finishedSync.syncEnabledStoreLevel(99770L);
      case "accessory" -> accessorySync.syncEnabledStoreLevel(99770L);
      default -> slabSync.syncEnabledStoreLevel(99770L);
    }
    amount(kind, 99781, "40");
    amount(kind, 99784, "20");
    missing(kind, 99783);
    status(kind, configurationId, "disabled");
    product(kind, 99786, "warehouse", false);
    update(kind, configurationId, "5");
    amount(kind, 99781, "40");
    missing(kind, 99786);
    status(kind, configurationId, "enabled");
    amount(kind, 99781, "50");
    amount(kind, 99782, "50");
    amount(kind, 99786, "50");
    if ("slab".equals(kind)) {
      assertThat(logs(99785)).isEmpty();
      assertThat(logs(99784)).hasSize(1);
      assertThat(logs(99786)).hasSize(1);
    } else {
      assertThat(variantLogs(kind, 99785)).isEmpty();
      assertThat(variantLogs(kind, 99784)).hasSize(1);
      assertThat(variantLogs(kind, 99786)).hasSize(1);
    }
    amount(kind, 99784, "20");
    amount(kind, 99785, "20");
    missing(kind, 99783);
    // The retained deleted product reference still protects the configuration from deletion.
    jdbc.update("DELETE FROM " + prices(kind) + " WHERE " + key(kind) + " IN (99781,99782,99786)");
    assertThatThrownBy(() -> {
      switch (kind) {
        case "finished" -> finished.deleteConfiguration(configurationId);
        case "accessory" -> accessory.deleteConfiguration(configurationId);
        default -> slab.deleteConfiguration(configurationId);
      }
    }).isInstanceOf(IllegalArgumentException.class);
  }

  private BaseEntity create(String kind, long levelId) {
    if ("finished".equals(kind)) {
      var value = new FinishedMarkupConfiguration(); value.setStoreLevelId(levelId); value.setPriceCoefficient(new BigDecimal("2"));
      return finished.createConfiguration(value);
    }
    if ("accessory".equals(kind)) {
      var value = new AccessoryMarkupConfiguration(); value.setStoreLevelId(levelId); value.setPriceCoefficient(new BigDecimal("2"));
      return accessory.createConfiguration(value);
    }
    var value = new SlabMarkupConfiguration(); value.setStoreLevelId(levelId); value.setPriceCoefficient(new BigDecimal("2"));
    return slab.createConfiguration(value);
  }
  private void update(String kind, long id, String coefficient) {
    if ("finished".equals(kind)) {
      var value = new FinishedMarkupConfiguration(); value.setPriceCoefficient(new BigDecimal(coefficient)); finished.updateConfiguration(id, value);
    } else if ("accessory".equals(kind)) {
      var value = new AccessoryMarkupConfiguration(); value.setPriceCoefficient(new BigDecimal(coefficient)); accessory.updateConfiguration(id, value);
    } else {
      var value = new SlabMarkupConfiguration(); value.setPriceCoefficient(new BigDecimal(coefficient)); slab.updateConfiguration(id, value);
    }
  }
  private void status(String kind, long id, String status) {
    switch (kind) {
      case "finished" -> finished.updateStatus(id, status);
      case "accessory" -> accessory.updateStatus(id, status);
      default -> slab.updateStatus(id, status);
    }
  }
  private String products(String kind) { return "slab".equals(kind) ? "slab_inventory" : kind + "_products"; }
  private String prices(String kind) { return "slab".equals(kind) ? "slab_prices" : kind + "_product_prices"; }
  private String key(String kind) { return "slab".equals(kind) ? "slab_id" : kind + "_product_id"; }
  private void product(String kind, long id, String status, boolean deleted) {
    if ("slab".equals(kind)) {
      jdbc.update("INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,cost_price) VALUES (?,? ,?,?,'selling',?,10)", id, "测试大板" + id, "SYNC-" + id, status, deleted);
    } else {
      jdbc.update("INSERT INTO " + products(kind) + " (id,name,sku,status,source_status,operations_deleted) VALUES (?,?,?,?,'selling',?)", id, "测试商品" + id, "SYNC-" + id, status, deleted);
      jdbc.update("INSERT INTO " + kind + "_product_variants (id," + key(kind) + ",variant_label,stock,cost_price) VALUES (?,?,'规格',1,10)", id, id);
      jdbc.update("INSERT INTO " + kind + "_product_guide_prices (" + key(kind) + ",sku_id,variant_label,price_coefficient,cost_price,price) VALUES (?,?,'规格',3,10,30)", id, id);
    }
  }
  private void price(String kind, long id, String source) {
    jdbc.update("INSERT INTO " + prices(kind) + " (" + key(kind) + ",store_level_id,store_level_name,price_coefficient,cost_price,price,price_source"
        + ("slab".equals(kind) ? "" : ",sku_id,variant_label") + ") VALUES (?,99770,'同步范围级别',2,10,20,?"
        + ("slab".equals(kind) ? ")" : ",?,'规格')"), "slab".equals(kind) ? new Object[]{id, source} : new Object[]{id, source, id});
  }
  private void amount(String kind, long id, String amount) {
    assertThat(jdbc.queryForObject("SELECT price FROM " + prices(kind) + " WHERE " + key(kind) + "=? AND store_level_id=99770", BigDecimal.class, id)).isEqualByComparingTo(amount);
  }
  private void missing(String kind, long id) {
    assertThat(jdbc.queryForList("SELECT price FROM " + prices(kind) + " WHERE " + key(kind) + "=? AND store_level_id=99770", BigDecimal.class, id)).isEmpty();
  }
}

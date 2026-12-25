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

  private long createPricedLevel(StoreLevel level) {
    var metadata = new StoreLevel();
    metadata.setName(level.getName());
    long id = levels.createLevel(metadata).getId();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_markup_configurations WHERE store_level_id=?",Long.class,id)).isZero();
    configure(id,level);
    return id;
  }

  private void configure(long id, StoreLevel input) {
    var identity = new CurrentIdentity(1L,1L,1L,1L,"supply-chain",null,null,"同步范围测试","all",
        List.of("OPERATOR"),List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity,null,List.of()));
    try { levels.updateCoefficients(id,input); } finally { admin(); }
  }
  private List<String> logs(long slabId) {
    return jdbc.queryForList("""
        SELECT change_details FROM slab_operation_logs
        WHERE slab_id=? AND operation_type='PRICE_UPDATE' AND operator_name='同步范围测试'
          AND business_client_code IN ('admin','supply-chain') AND operated_at IS NOT NULL ORDER BY id
        """, String.class, slabId);
  }

  @Test
  void tenThousandSlabsKeepManualPricesAndStockAcrossTierChanges() {
    admin();
    jdbc.update("""
        INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,cost_price)
        WITH digits AS (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4
          UNION ALL SELECT 5 UNION ALL SELECT 6 UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9),
        ids AS (SELECT 810000+a.n+10*b.n+100*c.n+1000*d.n id FROM digits a,digits b,digits c,digits d)
        SELECT id,CONCAT('大板',id),CONCAT('BULK-',id),'warehouse','selling',FALSE,10 FROM ids
        """);
    var level = new StoreLevel();
    level.setName("万件价格验证");
    level.coefficients = java.util.Map.of("finished", BigDecimal.ONE, "accessory", BigDecimal.ONE, "slab", BigDecimal.ONE);
    var id = createPricedLevel(level);
    String batch = " FROM slab_prices WHERE slab_id BETWEEN 810000 AND 819999 AND store_level_id=?";
    assertThat(jdbc.queryForObject("SELECT COUNT(DISTINCT slab_id)" + batch + " AND price=10", Long.class, id)).isEqualTo(10000);
    jdbc.update("UPDATE slab_prices SET price_source='manual',source_configuration_id=NULL,price=37 "
        + "WHERE slab_id BETWEEN 810000 AND 819999 AND MOD(slab_id,10)=0 AND store_level_id=?", id);
    var edit = new StoreLevel();
    edit.setName(level.getName());
    jdbc.update("DELETE FROM slab_prices WHERE slab_id=810001 AND store_level_id=?", id);
    edit.previousCoefficients = java.util.Map.of("slab", BigDecimal.ONE);
    edit.coefficients = java.util.Map.of("slab", new BigDecimal("1.00"));
    configure(id, edit);
    assertThat(jdbc.queryForObject("SELECT COUNT(*)" + batch, Long.class, id)).isEqualTo(9999);
    edit.coefficients = java.util.Map.of("slab", new BigDecimal("1.25"));
    configure(id, edit);
    assertThat(jdbc.queryForObject("SELECT COUNT(*)" + batch + " AND price=12.50 AND price_source='auto'", Long.class, id)).isEqualTo(9000);
    assertThat(jdbc.queryForObject("SELECT COUNT(*)" + batch + " AND price=37 AND price_source='manual'", Long.class, id)).isEqualTo(1000);
    assertThat(jdbc.queryForObject("""
        SELECT COUNT(*) FROM slab_inventory i LEFT JOIN slab_prices p ON p.slab_id=i.id AND p.store_level_id=?
        WHERE i.operations_deleted=FALSE AND i.cost_price IS NOT NULL AND p.id IS NULL
        """, Long.class, id)).isZero();
    var impact = levels.previewDelete(id).get("slab");
    assertThat(impact.manual()).isEqualTo(1000);
    assertThat(impact.automatic()).isGreaterThanOrEqualTo(9000);
    assertThat(levels.deleteLevel(id)).isTrue();
    assertThat(jdbc.queryForObject("SELECT COUNT(*)" + batch, Long.class, id)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_inventory WHERE id BETWEEN 810000 AND 819999 "
        + "AND status='warehouse' AND cost_price=10 AND operations_deleted=FALSE", Long.class)).isEqualTo(10000);
  }

  @Test
  void newTierFollowsThenLogsOnlyActualPricesAndVisibilityChanges() throws Exception {
    admin();
    product("slab", 99781, "warehouse", false);
    product("slab", 99782, "selling", false);
    product("slab", 99783, "recycle", true);
    jdbc.update("UPDATE slab_inventory SET cost_price=450 WHERE id=99781");
    var level = new StoreLevel();
    level.coefficients = java.util.Map.of("slab", new BigDecimal("1.8"), "finished", new BigDecimal("2"), "accessory", new BigDecimal("2"));
    level.setName("华中联动测试");
    Long id = createPricedLevel(level);
    assertThat(logs(99781)).hasSize(2);
    assertThat(json.readTree(logs(99781).getFirst()).has("新增级别价格快照")).isTrue();
    var addition = json.readTree(logs(99781).get(1)).path("价格层级");
    assertThat(addition.path("before").findValues("price")).allMatch(com.fasterxml.jackson.databind.JsonNode::isNull);
    assertThat(addition.at("/after/0/priceSource").asText()).isEqualTo("auto");
    assertThat(addition.at("/after/0/price").decimalValue()).isEqualByComparingTo("810");
    Long configId = jdbc.queryForObject("SELECT id FROM slab_markup_configurations WHERE store_level_id=?", Long.class, id);
    assertThat(jdbc.queryForObject("""
        SELECT price FROM slab_prices WHERE slab_id=99781 AND store_level_id=?
          AND price_source='auto' AND source_configuration_id=?
        """, BigDecimal.class, id, configId)).isEqualByComparingTo("810.00");
    update("slab", configId, "2.0001");
    update("slab", configId, "2.0001");
    assertThat(logs(99781)).hasSize(3);
    assertThat(logs(99782)).hasSize(3);
    assertThat(logs(99783)).isEmpty();
    var change = json.readTree(logs(99781).get(2)).path("价格层级");
    assertThat(change.at("/before/0/priceCoefficient").decimalValue()).isEqualByComparingTo("1.8");
    assertThat(change.at("/after/0/priceCoefficient").decimalValue()).isEqualByComparingTo("2.0001");
    assertThat(change.at("/after/0/price").decimalValue()).isEqualByComparingTo("900.05");

    levels.updateStatus(id, "disabled");
    levels.updateStatus(id, "disabled");
    update("slab", configId, "3");
    assertThat(logs(99781)).hasSize(4);
    assertThat(json.readTree(logs(99781).getLast()).at("/价格层级/after/0/price").decimalValue())
        .isEqualByComparingTo("1350");
    levels.updateStatus(id, "enabled");
    assertThat(logs(99781)).hasSize(4);
    assertThat(levels.deleteLevel(id)).isTrue();
    assertThat(logs(99781)).hasSize(5);
    var removal = json.readTree(logs(99781).getLast()).path("价格层级");
    assertThat(removal.at("/before/0/storeLevelName").asText()).isEqualTo("华中联动测试");
    assertThat(removal.at("/before/0/price").decimalValue()).isEqualByComparingTo("1350");
    assertThat(removal.path("after").size()).isZero();
  }

  @Test
  void disabledTierRemainsUntilDeletedEvenAfterLastStoreMoves() {
    admin();
    product("slab", 99781, "warehouse", false);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99770,'旧级别',1,'enabled'),(99771,'新级别',2,'enabled')");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99790,1,'联动门店','cityPartner',99770,'enabled')");
    levels.updateStatus(99770L, "disabled");
    assertThat(logs(99781)).isEmpty();
    stores.updateLevel(99790L, 99771L);
    assertThat(logs(99781)).isEmpty();
    assertThat(levels.deleteLevel(99770L)).isTrue();
    assertThat(logs(99781)).hasSize(1);
    var level = new StoreLevel();
    level.coefficients = java.util.Map.of("slab", new BigDecimal("1.8"), "finished", new BigDecimal("2"), "accessory", new BigDecimal("2"));
    level.setName("临时级别");
    assertThat(levels.deleteLevel(levels.createLevel(level).getId())).isTrue();
    assertThat(logs(99781)).hasSize(3);
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void variantTiersLogOncePerProductAndOnlyChangeAffectedSkus(String kind) throws Exception {
    admin();
    product(kind, 99781, "warehouse", false);
    product(kind, 99782, "selling", false);
    product(kind, 99783, "recycle", true);
    jdbc.update("INSERT INTO " + kind + "_product_variants (id," + key(kind)
        + ",variant_label,stock,cost_price) VALUES (99791,99781,'规格二',2,12.34)");
    jdbc.update("INSERT INTO " + kind + "_product_guide_prices (" + key(kind)
        + ",sku_id,variant_label,price_coefficient,cost_price,price) VALUES (99781,99791,'规格二',3,12.34,37.02)");
    var level = new StoreLevel();
    level.coefficients = java.util.Map.of("slab", new BigDecimal("1.8"), "finished", new BigDecimal("2"), "accessory", new BigDecimal("2"));
    level.setName("分规格联动测试");
    long id = createPricedLevel(level);
    assertThat(variantLogs(kind, 99781)).hasSize(2);
    assertThat(json.readTree(variantLogs(kind, 99781).getFirst()).has("新增级别价格快照")).isTrue();
    var added = json.readTree(variantLogs(kind, 99781).get(1)).path("层级价格");
    assertThat(added.path("before").findValues("price")).allMatch(com.fasterxml.jackson.databind.JsonNode::isNull);
    var priced = java.util.stream.StreamSupport.stream(added.path("after").spliterator(),false)
        .filter(row -> row.path("storeLevelId").asLong() == id).toList();
    assertThat(priced).hasSize(2);
    assertThat(priced).allSatisfy(row -> assertThat(row.path("priceSource").asText()).isEqualTo("auto"));
    assertThat(priced.get(0).path("price").decimalValue()).isEqualByComparingTo("20");
    assertThat(priced.get(1).path("price").decimalValue()).isEqualByComparingTo("24.68");
    long configuration = jdbc.queryForObject("SELECT id FROM " + kind + "_markup_configurations WHERE store_level_id=?",Long.class,id);
    jdbc.update("UPDATE " + prices(kind) + " SET price_source='manual',source_configuration_id=NULL"
        + " WHERE sku_id=99781 AND store_level_id=?", id);
    update(kind, configuration, "1.8");
    update(kind, configuration, "1.8");
    assertThat(variantLogs(kind, 99781)).hasSize(3);
    assertThat(variantLogs(kind, 99782)).hasSize(3);
    assertThat(variantLogs(kind, 99783)).isEmpty();
    var changed = json.readTree(variantLogs(kind, 99781).getLast()).path("层级价格");
    var oldPrices = changed.path("before");
    var newPrices = changed.path("after");
    assertThat(newPrices.size()).isEqualTo(oldPrices.size());
    assertThat(newPrices).filteredOn(row -> row.path("storeLevelId").asLong() == id)
        .extracting(row -> row.path("skuId").asLong()).containsExactly(99781L, 99791L);
    var deltas = java.util.stream.IntStream.range(0, oldPrices.size())
        .filter(i -> !oldPrices.get(i).equals(newPrices.get(i))).boxed().toList();
    assertThat(deltas).hasSize(1);
    int changedRow = deltas.getFirst();
    assertThat(newPrices.get(changedRow).path("skuId").asLong()).isEqualTo(99791L);
    assertThat(newPrices.get(changedRow).path("storeLevelId").asLong()).isEqualTo(id);
    assertThat(oldPrices.get(changedRow).path("price").decimalValue()).isEqualByComparingTo("24.68");
    assertThat(newPrices.get(changedRow).path("price").decimalValue()).isEqualByComparingTo("22.21");
    assertThat(jdbc.queryForList("SELECT price FROM " + prices(kind) + " WHERE " + key(kind)
        + "=99781 AND store_level_id=? ORDER BY sku_id", BigDecimal.class, id))
        .containsExactly(new BigDecimal("20.00"), new BigDecimal("22.21"));

    levels.updateStatus(id, "disabled");
    update(kind, configuration, "2.5");
    levels.updateStatus(id, "enabled");
    assertThat(variantLogs(kind, 99781)).hasSize(4);
    assertThat(jdbc.queryForList("SELECT price FROM " + prices(kind) + " WHERE " + key(kind)
        + "=99781 AND store_level_id=? ORDER BY sku_id", BigDecimal.class, id))
        .containsExactly(new BigDecimal("20.00"), new BigDecimal("30.85"));
    assertThat(levels.deleteLevel(id)).isTrue();
    assertThat(variantLogs(kind, 99781)).hasSize(5);
    var removed = json.readTree(variantLogs(kind, 99781).getLast()).path("层级价格");
    var previous = java.util.stream.StreamSupport.stream(removed.path("before").spliterator(), false).toList();
    var remaining = java.util.stream.StreamSupport.stream(removed.path("after").spliterator(), false).toList();
    var removedPrices = previous.stream().filter(row -> row.path("storeLevelId").asLong() == id).toList();
    assertThat(removedPrices).hasSize(2);
    assertThat(removedPrices).extracting(row -> row.path("priceSource").asText()).containsExactly("manual", "auto");
    assertThat(remaining).containsExactlyElementsOf(previous.stream().filter(row -> !removedPrices.contains(row)).toList());
    assertThat(remaining).noneMatch(row -> row.path("storeLevelId").asLong() == id);

  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory", "slab"})
  void deletingAPricedTierRecordsItsOriginalPositionAndName(String kind) throws Exception {
    admin();
    product(kind, 99781, "warehouse", false);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99770,'原有级别',500,'enabled')");
    price(kind, 99781, "manual");
    var level = new StoreLevel();
    level.coefficients = java.util.Map.of("slab", new BigDecimal("1.8"), "finished", new BigDecimal("2"), "accessory", new BigDecimal("2"));
    if ("slab".equals(kind)) {
      jdbc.update("UPDATE slab_inventory SET guide_price=30,guide_price_coefficient=3 WHERE id=99781");
    }
    level.setName("待移除级别");
    long id = createPricedLevel(level);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99772,'后一列',600,'enabled')");
    jdbc.update("UPDATE store_levels SET sort_order=550 WHERE id=?", id);
    assertThat(levels.deleteLevel(id)).isTrue();
    assertThat(jdbc.queryForList("SELECT operation_summary FROM " + kind + "_operation_logs WHERE "
        + ("slab".equals(kind) ? "slab_id" : "product_id")
        + "=? AND operator_name='同步范围测试' ORDER BY id", String.class, 99781))
        .containsExactly("新增价格层级「待移除级别」", "修改价格", "移除价格层级「待移除级别」");
    var history = "slab".equals(kind) ? logs(99781) : variantLogs(kind, 99781);
    var added = json.readTree(history.getFirst());
    var snapshot = added.at("/新增级别价格快照/after");
    var tiers = snapshot.path("tiers");
    assertThat(tiers.findValuesAsText("storeLevelName")).endsWith("原有级别", "待移除级别").doesNotContain("后一列");
    assertThat(tiers.get(tiers.size() - 2).get("priceSource").asText()).isEqualTo("manual");
    assertThat(tiers.get(tiers.size() - 2).get("price").decimalValue()).isEqualByComparingTo("20");
    assertThat(tiers.get(tiers.size() - 1).get("storeLevelId").asLong()).isEqualTo(id);
    assertThat(tiers.get(tiers.size()-1).path("price").isNull() || tiers.get(tiers.size()-1).path("price").isMissingNode()).isTrue();
    var priced = json.readTree(history.get(1)).path("slab".equals(kind) ? "价格层级" : "层级价格");
    assertThat(priced.path("after").findValues("price")).anyMatch(v -> v.decimalValue().compareTo(
        new BigDecimal("slab".equals(kind) ? "18" : "20"))==0);
    if ("slab".equals(kind)) {
      assertThat(snapshot.path("guidePrice").decimalValue()).isEqualByComparingTo("30");
      assertThat(snapshot.path("costPrice").decimalValue()).isEqualByComparingTo("10");
    } else {
      assertThat(added.at("/指导价/after/0/price").decimalValue()).isEqualByComparingTo("30");
      assertThat(added.at("/销售规格/after/0/skuId").asLong()).isEqualTo(99781);
    }
    var log = json.readTree(history.getLast());
    assertThat(log.has("新增级别价格快照")).isFalse();
    var change = log.path("slab".equals(kind) ? "价格层级" : "层级价格");
    var before = change.path("before");
    int index = 0;
    while (index < before.size() && before.get(index).path("storeLevelId").asLong() != id) index++;
    assertThat(index).isLessThan(before.size());
    assertThat(before.get(index).path("storeLevelName").asText()).isEqualTo("待移除级别");
    assertThat(before.get(index).path("price").decimalValue()).isEqualByComparingTo("slab".equals(kind) ? "18" : "20");
    assertThat(before.get(index).path("priceCoefficient").decimalValue()).isEqualByComparingTo("slab".equals(kind) ? "1.8" : "2");
    assertThat(before.get(index).path("priceSource").asText()).isEqualTo("auto");
    if (!"slab".equals(kind)) {
      assertThat(before.get(index - 1).path("storeLevelName").asText()).isEqualTo("原有级别");
      assertThat(before.get(index - 1).path("price").decimalValue()).isEqualByComparingTo("20");
      assertThat(before.get(index + 1).path("storeLevelName").asText()).isEqualTo("后一列");
      assertThat(change.path("after").get(index)).isEqualTo(before.get(index + 1));
      assertThat(log.at("/指导价/before/0/price").decimalValue()).isEqualByComparingTo("30");
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void priceChangesAndRemovalPreserveTheOrderedSalesSnapshot(String kind) throws Exception {
    admin();
    product(kind, 99781, "warehouse", false);
    jdbc.update("""
        INSERT INTO store_levels (id,name,sort_order,status) VALUES
        (99770,'华东中心店',500,'enabled'),(99771,'华南中心店',501,'enabled'),
        (99772,'华中中心店',502,'enabled'),(99773,'不可见级别',503,'disabled')
        """);
    jdbc.update("""
        UPDATE %s SET spec_dimensions='[{"key":"attribute_1","name":"共享一"},{"key":"attribute_2","name":"共享二"}]',
          attribute_display_order='{"sales":["attribute_1","attribute_2","attribute_6","attribute_4","attribute_5","attribute_3"]}',
          attribute_template_snapshot='[{"attributeId":1,"name":"共享一"},{"attributeId":2,"name":"共享二"},
            {"attributeId":3,"name":"共享三"},{"attributeId":4,"name":"专属一"},
            {"attributeId":5,"name":"专属二"},{"attributeId":6,"name":"专属三"}]'
        WHERE id=99781
        """.formatted(products(kind)));
    jdbc.update("""
        UPDATE %s_product_variants SET display_mode='layered',variant_label='选项1 / 10001.00',cost_price=20000,stock=5,
          sales_attributes='{"attribute_1":"选项1","attribute_2":"10001.00","attribute_3":"共享值",
            "attribute_4":"选项2","attribute_5":"1.00","attribute_6":"专属值"}',
          spec_group_ids='{"attribute_1":"g1","attribute_2":"g2"}' WHERE id=99781
        """.formatted(kind));
    jdbc.update("UPDATE " + kind + "_product_guide_prices SET cost_price=20000,price_coefficient=5,price=100000,"
        + "price_source='auto' WHERE sku_id=99781");
    price(kind, 99781, "manual");
    long configId = create(kind, 99771L).getId();
    update(kind, configId, "2.2");
    levels.updateStatus(99771L, "disabled");
    assertThat(variantLogs(kind, 99781)).hasSize(2);
    assertThat(levels.deleteLevel(99771L)).isTrue();
    var logs = variantLogs(kind, 99781);
    assertThat(logs).hasSize(3);
    for (int i = 0; i < logs.size(); i++) {
      var log = json.readTree(logs.get(i));
      for (var field : List.of("销售规格", "销售属性名称", "字段顺序", "规格维度", "指导价")) {
        assertThat(log.path(field).path("after")).isEqualTo(log.path(field).path("before"));
      }
      var variant = log.at("/销售规格/before/0");
      assertThat(variant.path("displayMode").asText()).isEqualTo("layered");
      assertThat(variant.path("salesAttributes").size()).isEqualTo(6);
      assertThat(variant.at("/salesAttributes/attribute_6").asText()).isEqualTo("专属值");
      assertThat(variant.at("/specGroupIds/attribute_1").asText()).isEqualTo("g1");
      assertThat(variant.path("stock").asInt()).isEqualTo(5);
      assertThat(variant.path("costPrice").decimalValue()).isEqualByComparingTo("20000");
      assertThat(log.at("/销售属性名称/before").size()).isEqualTo(6);
      assertThat(log.at("/销售属性名称/before/attribute_3").asText()).isEqualTo("共享三");
      assertThat(log.at("/规格维度/before/1/name").asText()).isEqualTo("共享二");
      assertThat(log.at("/字段顺序/before/sales/2").asText()).isEqualTo("attribute_6");
      var guide = log.at("/指导价/before/0");
      assertThat(guide.path("skuId").asLong()).isEqualTo(99781L);
      assertThat(guide.path("priceCoefficient").decimalValue()).isEqualByComparingTo("5");
      assertThat(guide.path("price").decimalValue()).isEqualByComparingTo("100000");
      assertThat(guide.path("priceSource").asText()).isEqualTo("auto");
      var before = log.at("/层级价格/before");
      var after = log.at("/层级价格/after");
      int target = before.findValuesAsText("storeLevelName").indexOf("华南中心店");
      assertThat(target).isPositive();
      assertThat(before.findValuesAsText("storeLevelName")).contains("不可见级别");
      assertThat(before.get(target - 1).path("storeLevelName").asText()).isEqualTo("华东中心店");
      assertThat(before.get(target - 1).path("priceSource").asText()).isEqualTo("manual");
      assertThat(before.get(target - 1).path("price").decimalValue()).isEqualByComparingTo("20");
      assertThat(before.get(target + 1).path("storeLevelName").asText()).isEqualTo("华中中心店");
      assertThat(before.get(target + 1).path("price").isNull()).isTrue();
      assertThat(after.get(target - 1)).isEqualTo(before.get(target - 1));
      assertThat(after.get(i == 2 ? target : target + 1)).isEqualTo(before.get(target + 1));
      if (i == 0) assertThat(before.get(target).path("price").isNull()).isTrue();
      else assertThat(before.get(target).path("price").decimalValue()).isEqualByComparingTo(i == 1 ? "40000" : "44000");
      if (i == 2) assertThat(after.findValuesAsText("storeLevelName")).doesNotContain("华南中心店");
      else assertThat(after.get(target).path("price").decimalValue()).isEqualByComparingTo(i == 0 ? "40000" : "44000");
    }
  }

  private List<String> variantLogs(String kind, long product) {
    return jdbc.queryForList("SELECT change_details FROM " + kind + "_operation_logs"
        + " WHERE product_id=? AND operation_type='PRICE_UPDATE' AND operator_name='同步范围测试'"
        + " AND business_client_code IN ('admin','supply-chain') AND operated_at IS NOT NULL ORDER BY id", String.class, product);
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
    jdbc.update("UPDATE " + products(kind) + " SET source_status='purged' WHERE id=99784");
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
    amount(kind, 99781, "50");
    amount(kind, 99786, "50");
    amount(kind, 99784, "20");
    amount(kind, 99785, "20");
    missing(kind, 99783);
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
    if (deleted) jdbc.update("UPDATE " + products(kind) + " SET source_status='purged' WHERE id=?",id);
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

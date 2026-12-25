package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.support.SpringContainerTestSupport;
import com.zdm.platform.security.CurrentIdentity;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class SlabCollaborationApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("slab_collaboration").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ProductLifecycleService lifecycle;
  @Autowired private SlabInventoryService slabs;
  @Autowired private SlabOperationLogService logs;
  @Autowired private SlabPriceService prices;
  @Autowired private SlabMarkupConfigurationService priceConfigurations;
  @Autowired private com.zdm.platform.store.StoreLevelService storeLevels;
  @Autowired private SlabPriceConfigurationSyncService slabSync;
  @Autowired private org.mybatis.spring.SqlSessionTemplate sqlSession;

  private void identity(String client, String scope, String... permissions) {
    var user = new CurrentIdentity(1L, 1L, 1L, 1L, client, null, null, "大板协同测试", scope,
        List.of("OPERATOR"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
  }
  @AfterEach void clear() { SecurityContextHolder.clearContext(); }
  private void fixture(String status, String source, boolean deleted, long creator) {
    jdbc.update("INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,created_by_account_id,stock,cost_price) VALUES (99601,'协同大板','SLAB-COLLAB',?,?,?,?,2,10)", "offShelf".equals(status) ? "warehouse" : status, "offShelf".equals(source) ? "warehouse" : source, deleted, creator);
    if ("offShelf".equals(source)) jdbc.update("UPDATE slab_inventory SET source_block_reason='OFF_SHELF' WHERE id=99601");
  }
  @Test void listKeepsClientVisibilityAndCreatorScopeAfterSqlFiltering() {
    fixture("warehouse", "selling", false, 1L);
    jdbc.update("INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,created_by_account_id,stock,cost_price) VALUES "
        + "(99602,'其他创建者大板','SLAB-SCOPE-OTHER','warehouse','selling',FALSE,2,2,10),"
        + "(99603,'来源已删除大板','SLAB-SCOPE-PURGED','warehouse','purged',FALSE,1,2,10),"
        + "(99604,'运营已删除大板','SLAB-SCOPE-DELETED','warehouse','selling',TRUE,1,2,10)");

    identity("supply-chain", "self", "all");
    assertThat(visibleFixtureIds()).containsExactlyInAnyOrder(99601L, 99604L);
    identity("supply-chain", "all", "all");
    assertThat(visibleFixtureIds()).containsExactlyInAnyOrder(99601L, 99602L, 99604L);
    jdbc.update("UPDATE slab_inventory SET source_status='warehouse' WHERE id=99604");
    sqlSession.clearCache();
    identity("admin", "self", "all");
    assertThat(visibleFixtureIds()).containsExactlyInAnyOrder(99601L);
    identity("admin", "all", "all");
    assertThat(visibleFixtureIds()).containsExactlyInAnyOrder(99601L, 99602L);
  }

  private List<Long> visibleFixtureIds() {
    return slabs.listWithPrices().stream().map(SlabInventory::getId)
        .filter(id -> id >= 99601 && id <= 99604).toList();
  }
  @Test void slabListPriceQueriesStayBoundedAsInventoryGrows() {
    fixture("warehouse", "selling", false, 1L);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99609,'列表价格级别',1)");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,"
        + "price_coefficient,cost_price,price,price_source) "
        + "VALUES (99601,99609,'旧级别名称',1.2,10,12,'manual')");
    identity("admin", "all", "all");
    sqlSession.clearCache();
    long beforeOne = selectCount();
    var oneSlab = slabs.listWithPrices().stream().filter(item -> item.getId() == 99601L)
        .findFirst().orElseThrow();
    long one = selectCount() - beforeOne;
    assertThat(oneSlab.getMarkupPrices()).extracting(SlabPrice::getStoreLevelName)
        .containsExactly("列表价格级别");

    jdbc.update("INSERT INTO slab_inventory "
        + "(id,name,serial_no,status,source_status,operations_deleted,created_by_account_id,stock,cost_price) "
        + "VALUES (99602,'列表大板二','SLAB-LIST-2','warehouse','selling',FALSE,1,2,10),"
        + "(99603,'列表大板三','SLAB-LIST-3','warehouse','selling',FALSE,1,2,10)");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,"
        + "price_coefficient,cost_price,price,price_source) "
        + "VALUES (99602,99609,'旧级别名称',1.2,10,12,'manual'),"
        + "(99603,99609,'旧级别名称',1.2,10,12,'manual')");
    sqlSession.clearCache();
    long beforeThree = selectCount();
    var threeSlabs = slabs.listWithPrices().stream()
        .filter(item -> item.getId() >= 99601L && item.getId() <= 99603L).toList();
    long three = selectCount() - beforeThree;
    assertThat(threeSlabs).hasSize(3);
    for (var slab : threeSlabs) {
      assertThat(slab.getMarkupPrices()).extracting(SlabPrice::getId)
          .containsExactlyElementsOf(prices.listPrices(slab.getId()).stream().map(SlabPrice::getId).toList());
      assertThat(slab.getMarkupPrices()).extracting(SlabPrice::getStoreLevelName)
          .containsExactly("列表价格级别");
    }
    System.out.printf("slab list SELECT count: one=%d, three=%d%n", one, three);
    assertThat(three).withFailMessage("slab list SELECT count: one=%d, three=%d", one, three)
        .isLessThanOrEqualTo(one + 2);
  }

  private long selectCount() {
    return jdbc.queryForObject("SHOW SESSION STATUS LIKE 'Com_select'",
        (row, index) -> row.getLong("Value"));
  }
  @Test void sourcePricePermissionOnlyChangesWarehouseAndSellingCost() throws Exception {
    fixture("warehouse", "warehouse", true, 1L);
    for (String[] state : new String[][] {{"warehouse", "warehouse"}, {"selling", "selling"}}) {
      jdbc.update("UPDATE slab_inventory SET source_status=? WHERE id=99601", state[0]);
      sqlSession.clearCache();
      identity("supply-chain", "all", "supply-chain.slab-management." + state[1] + ".price");
      mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json")
          .content("{\"costPrice\":21,\"name\":\"夹带名称\"}"))
          .andExpect(status().isForbidden());
      identity("supply-chain", "all", "supply-chain.slab-management." + state[1] + ".edit");
      mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json")
          .content("{\"costPrice\":21,\"name\":\"夹带名称\"}"))
          .andExpect(status().isOk());
      assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=99601", BigDecimal.class))
          .isEqualByComparingTo("21");
      assertThat(jdbc.queryForObject("SELECT name FROM slab_inventory WHERE id=99601", String.class)).isEqualTo("协同大板");
      assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=99601", String.class)).isEqualTo(state[0]);
    }
    jdbc.update("UPDATE slab_inventory SET source_status='recycle' WHERE id=99601");
    sqlSession.clearCache();
    identity("supply-chain", "all", "supply-chain.slab-management.recycle.edit");
    mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json")
        .content("{\"costPrice\":22}"))
        .andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=99601", BigDecimal.class))
        .isEqualByComparingTo("21");
    jdbc.update("UPDATE slab_inventory SET source_status='soldOut' WHERE id=99601");
    sqlSession.clearCache();
    identity("supply-chain", "all", "supply-chain.slab-management.sold-out.edit");
    mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json")
        .content("{\"costPrice\":22}"))
        .andExpect(status().isBadRequest());
  }
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void missingOrDisabledPartnerConfigurationAllowsInitialPricingAndManualCompletion(boolean disabledConfiguration) {
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99609,'未配置合伙人',1)");
    if (disabledConfiguration) {
      jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'未配置合伙人',1.4,1,'disabled',false)");
    }
    jdbc.update("INSERT INTO slab_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    fixture("warehouse", "selling", false, 1L);
    identity("supply-chain", "all", "all");
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB,99601L);
    assertThat(slabs.getById(99601L).getOperationsDeleted()).isFalse();
    assertThat(slabs.getById(99601L).getStatus()).isEqualTo("warehouse");
    if (disabledConfiguration) {
      prices.requireCompletePrices(99601L);
      assertThat(prices.listPrices(99601L)).singleElement().satisfies(row -> {
        assertThat(row.getPriceSource()).isEqualTo("auto");
        assertThat(row.getPrice()).isEqualByComparingTo("14");
      });
    } else {
      assertThat(prices.listPrices(99601L)).isEmpty();
      assertThatThrownBy(() -> prices.requireCompletePrices(99601L)).hasMessageContaining("请完善全部大板价格");
    }
    identity("admin", "all", "all");
    var price = new SlabPrice();
    price.setStoreLevelId(99609L);
    price.setPriceCoefficient(new java.math.BigDecimal("1.5"));
    price.setCostPrice(new java.math.BigDecimal("10"));
    price.setPrice(new java.math.BigDecimal("15"));
    price.setPriceSource("manual");
    prices.replacePrices(99601L,List.of(price));
    prices.requireCompletePrices(99601L);
    assertThat(prices.listPrices(99601L).getFirst().getPriceSource()).isEqualTo("manual");
    jdbc.update("UPDATE slab_inventory SET cost_price=20 WHERE id=99601");
    sqlSession.clearCache();
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB,99601L);
    assertThat(prices.listPrices(99601L).getFirst().getPriceCoefficient()).isEqualByComparingTo(disabledConfiguration ? "1.4" : "1.5");
    assertThat(prices.listPrices(99601L).getFirst().getPrice()).isEqualByComparingTo(disabledConfiguration ? "28" : "30");
  }

  @ParameterizedTest
  @ValueSource(strings = {"warehouse", "selling", "recycle"})
  void onlySupplyCanPurgeAndOperationsReadsLegacyLogs(String beforeStatus) {
    fixture(beforeStatus, "offShelf", false, 1L);
    identity("admin", "all", "all");
    assertThatThrownBy(() -> slabs.removeById(99601L))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThatThrownBy(() -> slabs.deleteFromManagement(99601L,null,null))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601",Integer.class)).isZero();
    identity("supply-chain", "all", "all");
    slabs.deleteFromManagement(99601L,null,null);
    slabs.removeById(99601L);
    identity("admin", "all", "all");
    assertThat(jdbc.queryForObject("SELECT after_status FROM slab_operation_logs WHERE slab_id=99601 AND operation_type='PURGE'", String.class))
        .isEqualTo("purged");
    var recorded = logs.listPage("SLAB-COLLAB", "PURGE", null, null, null, 1, 10).records().getFirst();
    assertThat(recorded.getBeforeStatus()).isEqualTo("recycle");
    assertThat(recorded.getAfterStatus()).isEqualTo("purged");
    jdbc.update("UPDATE slab_operation_logs SET after_status=NULL WHERE slab_id=99601 AND operation_type='PURGE'");
    var legacy = logs.listPage("SLAB-COLLAB", "PURGE", null, null, null, 1, 10).records().getFirst();
    assertThat(legacy.getBeforeStatus()).isEqualTo("recycle");
    assertThat(legacy.getAfterStatus()).isNull();
    assertThat(jdbc.queryForObject("SELECT after_status FROM slab_operation_logs WHERE slab_id=99601 AND operation_type='PURGE'", String.class)).isNull();
  }

  @ParameterizedTest
  @CsvSource({"enabled,enabled,true", "disabled,enabled,true", "enabled,disabled,true", "disabled,disabled,true"})
  void validatedConfigurationBackfillsBothEnabledAndDisabledStoreLevels(String levelStatus, String configurationStatus, boolean shouldBackfill) {
    fixture("warehouse", "selling", false, 1L);
    identity("admin", "all", "all");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99609,'四级合伙人回归',1,?)", levelStatus);
    jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'四级合伙人回归',1.4,1,'disabled',false)");
    priceConfigurations.updateStatus(99609L, configurationStatus);
    assertThat(prices.listPrices(99601L)).hasSize(shouldBackfill ? 1 : 0);
    if (shouldBackfill) {
      assertThat(prices.listPrices(99601L).getFirst().getPrice()).isEqualByComparingTo("14");
      assertThat(prices.listPrices(99601L).getFirst().getPriceSource()).isEqualTo("auto");
    }
    // Existing manual prices are retained when toggling the configuration again.
    jdbc.update("DELETE FROM slab_prices WHERE slab_id=99601");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES (99601,99609,'四级合伙人回归',1.6,10,16,'manual')");
    sqlSession.clearCache();
    priceConfigurations.updateStatus(99609L, configurationStatus);
    sqlSession.clearCache();
    assertThat(prices.listPrices(99601L)).hasSize(1);
    assertThat(prices.listPrices(99601L).getFirst().getPrice()).isEqualByComparingTo("16");
    assertThat(prices.listPrices(99601L).getFirst().getPriceSource()).isEqualTo("manual");
  }

  @ParameterizedTest
  @CsvSource({"enabled,false,10,true", "enabled,false,0,true", "disabled,false,10,true", "enabled,true,10,false", "missing,false,10,false"})
  void levelStatusAloneDoesNotRepriceButExplicitSyncUsesOnlyVerifiedConfiguration(
      String configurationStatus, boolean legacySeeded, int cost, boolean shouldBackfill) {
    fixture("warehouse", "selling", false, 1L);
    identity("admin", "all", "all");
    jdbc.update("UPDATE slab_inventory SET cost_price=? WHERE id=99601", cost);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99609,'四级合伙人回归',1,'disabled')");
    if (!"missing".equals(configurationStatus)) {
      jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'四级合伙人回归',1.4,1,?,?)", configurationStatus, legacySeeded);
    }
    storeLevels.updateStatus(99609L, "enabled");
    storeLevels.updateStatus(99609L, "enabled");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", Integer.class)).isZero();
    slabSync.syncEnabledStoreLevel(99609L);
    slabSync.syncEnabledStoreLevel(99609L);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", Integer.class))
        .isEqualTo(shouldBackfill ? 1 : 0);
    if (shouldBackfill) {
      assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", BigDecimal.class))
          .isEqualByComparingTo(BigDecimal.valueOf(cost).multiply(new BigDecimal("1.4")));
      assertThat(jdbc.queryForObject("SELECT price_source FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", String.class)).isEqualTo("auto");
      assertThat(jdbc.queryForObject("SELECT source_configuration_id FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", Long.class)).isEqualTo(99609L);
    }
    jdbc.update("DELETE FROM slab_prices WHERE slab_id=99601");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES (99601,99609,'四级合伙人回归',1.6,10,16,'manual')");
    storeLevels.updateStatus(99609L, "disabled");
    storeLevels.updateStatus(99609L, "enabled");
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", BigDecimal.class)).isEqualByComparingTo("16");
    assertThat(jdbc.queryForObject("SELECT price_source FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", String.class)).isEqualTo("manual");
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void sourcePublishUpdatesDisabledLevelWithEnabledConfiguration(boolean historicalPrice) {
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99609,'停用四级',1,'disabled')");
    jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'停用四级',1.4,1,'enabled',false)");
    fixture("warehouse", "warehouse", true, 1L);
    jdbc.update("INSERT INTO slab_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id) VALUES (99609,'上架测试供应商','platform',0)");
    jdbc.update("INSERT INTO slab_color_categories (id,name) VALUES (99609,'上架测试色系')");
    jdbc.update("INSERT INTO slab_colors (id,category_id,name) VALUES (99609,99609,'上架测试颜色')");
    jdbc.update("INSERT INTO slab_grades (id,code,name) VALUES (99609,'TEST','上架测试等级')");
    for (long mediaId : List.of(99701L, 99702L, 99703L)) {
      jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code,status) VALUES (?,UUID(),?,'image','image/png','supply-chain','active')", mediaId, "disabled-level-" + mediaId);
    }
    jdbc.update("UPDATE slab_inventory SET supplier_id=(SELECT MIN(id) FROM suppliers),variety_id=(SELECT MIN(id) FROM slab_varieties),origin_id=(SELECT MIN(id) FROM slab_origins),texture_id=(SELECT MIN(id) FROM slab_textures),color_id=(SELECT MIN(id) FROM slab_colors),grade_id=(SELECT MIN(id) FROM slab_grades),length_mm=2000,width_mm=1800,thickness_mm=20,main_image_media_id=99701,scan_image_media_id=99702,design_image_media_id=99703 WHERE id=99601");
    if (historicalPrice) {
      jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id) VALUES (99601,99609,'停用四级',1.2,10,12,'auto',99609)");
    }
    identity("supply-chain", "all", "all");
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB,99601L);
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "selling");
    assertThat(prices.listPrices(99601L)).hasSize(1);
    var saved = prices.listPrices(99601L).getFirst();
    assertThat(saved.getPrice()).isEqualByComparingTo("14");
    assertThat(saved.getPriceSource()).isEqualTo("auto");
    assertThat(saved.getSourceConfigurationId()).isEqualTo(99609L);
    identity("admin", "all", "all");
    assertThatThrownBy(() -> prices.replacePrices(99601L, List.of())).hasMessageContaining("请完善全部大板价格");
    saved.setPriceSource("manual");
    saved.setPriceCoefficient(new BigDecimal("1.6"));
    saved.setPrice(new BigDecimal("16"));
    prices.replacePrices(99601L, List.of(saved));
    sqlSession.clearCache();
    assertThat(prices.listPrices(99601L)).hasSize(1);
    assertThat(prices.listPrices(99601L).getFirst().getPrice()).isEqualByComparingTo("16");
    assertThat(prices.listPrices(99601L).getFirst().getPriceSource()).isEqualTo("manual");
  }

  @Test
  void supplyChainShelfRequiresFullPricingButWarehouseCostIsEditable() throws Exception {
    jdbc.update("UPDATE store_levels SET status='disabled'");
    fixture("warehouse", "warehouse", true, 1L);
    jdbc.update("DELETE FROM slab_guide_price_settings");
    jdbc.update("DELETE FROM slab_markup_configurations");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id) VALUES (99609,'上架测试供应商','platform',0)");
    jdbc.update("INSERT INTO supplier_supply_type_links (supplier_id,supply_type_id) VALUES (99609,1)");
    jdbc.update("INSERT INTO slab_color_categories (id,name) VALUES (99609,'上架测试色系')");
    jdbc.update("INSERT INTO slab_colors (id,category_id,name) VALUES (99609,99609,'上架测试颜色')");
    jdbc.update("INSERT INTO slab_grades (id,code,name) VALUES (99609,'TEST','上架测试等级')");
    for (long mediaId : List.of(99701L, 99702L, 99703L)) {
      jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code,status) VALUES (?,UUID(),?,'image','image/png','supply-chain','active')", mediaId, "unpriced-slab-" + mediaId);
    }
    jdbc.update("UPDATE slab_inventory SET supplier_id=99609,variety_id=(SELECT MIN(id) FROM slab_varieties),origin_id=(SELECT MIN(id) FROM slab_origins),texture_id=(SELECT MIN(id) FROM slab_textures),color_id=(SELECT MIN(id) FROM slab_colors),grade_id=(SELECT MIN(id) FROM slab_grades),length_mm=2000,width_mm=1800,thickness_mm=20,main_image_media_id=99701,scan_image_media_id=99702,design_image_media_id=99703 WHERE id=99601");
    identity("supply-chain", "all", "all");
    assertThatThrownBy(() -> lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "selling"))
        .hasMessageContaining("商品定价未完成");
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=99601", String.class)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=99601", BigDecimal.class)).isNull();
    assertThat(jdbc.queryForObject("SELECT guide_price_coefficient FROM slab_inventory WHERE id=99601", BigDecimal.class)).isNull();
    mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json").content("{\"costPrice\":21}"))
        .andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=99601", BigDecimal.class)).isEqualByComparingTo("21");
    identity("admin", "all", "all");
    assertThatThrownBy(() -> slabs.updateStatuses(List.of(99601L), "selling", null, null))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
  }

  @Test
  void disabledLevelAssignedToStoreStillPricesNewSlabs() {
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels (id,name,status,sort_order) VALUES (99619,'已有大板门店级别','enabled',1)");
    jdbc.update("UPDATE stores SET store_level_id=99619 WHERE id=1");
    jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99619,99619,'已有大板门店级别',1.4,1,'enabled',false)");
    jdbc.update("INSERT INTO slab_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    fixture("warehouse", "selling", false, 1L);
    identity("supply-chain", "all", "all");
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB, 99601L);
    identity("admin", "all", "all");
    storeLevels.updateStatus(99619L, "disabled");
    assertThat(prices.listPrices(99601L)).singleElement().satisfies(price ->
        assertThat(price.getPrice()).isEqualByComparingTo("14"));
    jdbc.update("INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,created_by_account_id,stock,cost_price) VALUES (99602,'停用后新大板','SLAB-DISABLED-LEVEL','warehouse','selling',FALSE,1,2,20)");
    identity("supply-chain", "all", "all");
    lifecycle.reprice(ProductLifecycleService.Kind.SLAB, 99602L);
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=99602 AND store_level_id=99619", BigDecimal.class))
        .isEqualByComparingTo("28");
    prices.requireCompletePrices(99602L);
  }

  @Test void batchOperationsKeepIndividualLogsWithoutBatchNumber() throws Exception {
    fixture("recycle", "selling", false, 1L);
    jdbc.update("INSERT INTO slab_inventory (id,name,serial_no,status,source_status,operations_deleted,created_by_account_id,stock,cost_price) VALUES (99602,'协同大板2','SLAB-COLLAB-2','recycle','selling',false,1,2,10)");
    identity("admin", "all", "all");
    slabs.updateStatuses(List.of(99601L,99602L), "offShelf", "库存异常", "逐片核实");
    var records = logs.listPage("SLAB-COLLAB", null, null, null, null, 1, 10).records();
    assertThat(records).hasSize(2);
    var mapper = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules();
    for (var record : records) {
      assertThat(record.getOperationType()).isEqualTo("OFF_SHELF");
      assertThat(record.getStandardReason()).isEqualTo("库存异常");
      assertThat(record.getDetailReason()).isEqualTo("逐片核实");
      assertThat(mapper.valueToTree(record).has("batchNo")).isFalse();
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='slab_operation_logs' AND column_name='batch_no'", Integer.class)).isZero();
  }

  @Test void arrivalSnapshotsAndLegacyReplayPreserveHistoricalDimensionsAndPrices() throws Exception {
    fixture("warehouse", "selling", false, 1L);
    identity("supply-chain", "all", "all");
    jdbc.update("UPDATE slab_inventory SET length_mm=2000,width_mm=1800,thickness_mm=20,area_square_meter=3.6 WHERE id=99601");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99552,'日志缺价级别',1)");
    // Model a saved receipt from before the operations warehouse was retired.
    var fields = jdbc.queryForMap("SELECT name AS 大板名称, length_mm AS 长度, area_square_meter AS 面积,"
        + " cost_price AS 成本价, main_image_media_id AS `1:1主图` FROM slab_inventory WHERE id=99601");
    fields.put("价格层级", ArrivalLogPriceTiers.complete(jdbc, "slab", List.of(), List.of()));
    var snapshot = logs.creationSnapshot(fields);
    @SuppressWarnings("unchecked")
    var tiers = (java.util.Map<String, Object>) snapshot.get("价格层级");
    tiers.put("complete", true);
    var captured = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules().valueToTree(snapshot);
    assertThat(captured.path("价格层级").path("complete").asBoolean()).isTrue();
    assertThat(captured.path("价格层级").path("after").findValuesAsText("missingReason"))
        .contains("未配置价格系数，未生成价格");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_prices WHERE slab_id=99601 AND store_level_id=99552", Long.class)).isZero();
    logs.record(slabs.getById(99601L), "CREATE", null, "warehouse", null, null, "MANUAL", snapshot);
    assertThat(jdbc.queryForObject("SELECT operation_summary FROM slab_operation_logs WHERE slab_id=99601 ORDER BY id DESC LIMIT 1", String.class)).isEqualTo("发布商品");
    identity("admin", "all", "all");
    logs.record(slabs.getById(99601L), "SOURCE_SHELF", null, "warehouse", null, null, "SUPPLY_CHAIN", snapshot);
    logs.record(slabs.getById(99601L), "SOURCE_SYNC", "warehouse", "warehouse", null, null, "SUPPLY_CHAIN",
        java.util.Map.of("来源状态",java.util.Map.of("before","warehouse","after","selling"),
            "入仓价格",java.util.Map.of("before",List.of(),"after",List.of(java.util.Map.of("cost_price",10,"guide_price",20,"guide_price_coefficient",2)))));
    logs.record(slabs.getById(99601L), "SOURCE_SYNC", "warehouse", "warehouse", null, null, "SUPPLY_CHAIN",
        java.util.Map.of("来源状态", java.util.Map.of("before", "warehouse", "after", "selling")));
    jdbc.update("UPDATE slab_inventory SET length_mm=9000,area_square_meter=16.2,cost_price=99 WHERE id=99601");
    var records=logs.listPage("SLAB-COLLAB","SOURCE_SHELF",null,null,null,1,10).records();
    assertThat(records).hasSize(2);
    var combined = logs.listPage("SLAB-COLLAB", null, null, null, null, 1, 10);
    assertThat(combined.total()).isEqualTo(3);
    assertThat(combined.records()).extracting(row -> row.getOperationType())
        .containsExactlyInAnyOrder("CREATE","SOURCE_SHELF","SOURCE_SYNC");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601 AND business_client_code='admin'", Long.class))
        .isEqualTo(3);
    var json=new com.fasterxml.jackson.databind.ObjectMapper();
    for(var record:records) {
      var details=json.readTree(record.getChangeDetails());
      assertThat(record.getOperationSummary()).isEqualTo(jdbc.queryForObject("SELECT operation_summary FROM slab_operation_logs WHERE id=?",String.class,record.getId()));
      assertThat(record.getBeforeStatus()).isEqualTo(jdbc.queryForObject("SELECT before_status FROM slab_operation_logs WHERE id=?",String.class,record.getId()));
      assertThat(details.path("长度").path("after").asInt()).isEqualTo(2000);
      assertThat(details.path("面积").path("after").decimalValue()).isEqualByComparingTo("3.6");
      assertThat(details.path("成本价").path("after").asInt()).isEqualTo(10);
      assertThat(details.has("入仓价格")).isEqualTo("SOURCE_SYNC".equals(record.getOperationType()));
      assertThat(details.has("1:1主图")).isTrue();
    }
  }

  private String permissionScope(String status) {
    return switch (status) { case "offShelf" -> "off-shelf"; case "soldOut" -> "sold-out"; default -> status; };
  }

  @ParameterizedTest
  @ValueSource(strings = {"warehouse", "selling", "recycle"})
  void zeroStockIsReadOnlyAndRecycleTakesPrecedenceOnSupplyOnly(String source) throws Exception {
    fixture("warehouse", source, false, 1L);
    jdbc.update("UPDATE slab_inventory SET stock=0 WHERE id=99601");
    identity("supply-chain", "all", "all");
    String state = "recycle".equals(source) ? "recycle" : "soldOut";
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.effectiveStatus").value(state));
    mvc.perform(put("/api/admin/slabs/99601/source-cost").contentType("application/json")
            .content("{\"costPrice\":99}")).andExpect(status().isBadRequest());
    mvc.perform(put("/api/admin/slabs/99601").contentType("application/json")
            .content("{\"name\":\"不得恢复\",\"stock\":1,\"blockNo\":\"HL-001\"}"))
        .andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT stock FROM slab_inventory WHERE id=99601", Integer.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=99601", BigDecimal.class))
        .isEqualByComparingTo("10");
    identity("admin", "all", "all");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/slabs")).andExpect(status().isOk()).andExpect(jsonPath("$.data[?(@.id == 99601)]").isEmpty());
  }

  @ParameterizedTest
  @ValueSource(strings = {"warehouse", "selling", "soldOut", "recycle"})
  void detailRequiresTheActualTabPermission(String state) throws Exception {
    fixture("warehouse", state, false, 1L);
    String prefix = "admin.slab-management." + permissionScope(state);
    identity("admin", "all", prefix + ".view");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    identity("admin", "all", prefix + ".view", prefix + ".detail");
    if (!"selling".equals(state)) {
      mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    } else {
      mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.effectiveStatus").value(state)).andExpect(jsonPath("$.data.stock").value(2));
    }
    String other = "warehouse".equals(state) ? "selling" : "warehouse";
    identity("admin", "all", prefix + ".view", "admin.slab-management." + other + ".detail");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
  }

  @Test void detailHonorsCreatorScopeAndIgnoresTheRetiredOperationsFlag() throws Exception {
    fixture("warehouse", "selling", false, 2L);
    identity("admin", "self", "admin.slab-management.selling.view", "admin.slab-management.selling.detail");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isBadRequest());
    identity("admin", "all", "all");
    jdbc.update("UPDATE slab_inventory SET operations_deleted=TRUE WHERE id=99601");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.effectiveStatus").value("selling"));
    mvc.perform(get("/api/admin/slabs")).andExpect(jsonPath("$.data[?(@.id == 99601)]").isNotEmpty());
  }

  @Test void supervisionRetainsSourceAuditHistoryWithoutAPurgedListing() throws Exception {
    fixture("selling", "selling", false, 1L);
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", "待核对库存");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "recycle");
    slabs.removeById(99601L);
    assertThat(jdbc.queryForList("SELECT operation_type FROM slab_operation_logs WHERE slab_id=99601 AND business_client_code='supply-chain' ORDER BY id",String.class))
        .containsExactly("OFF_SHELF","DELETE_TO_RECYCLE","PURGE");
    assertThat(jdbc.queryForObject("SELECT standard_reason FROM slab_operation_logs WHERE slab_id=99601 AND operation_type='OFF_SHELF'",String.class)).isEqualTo("库存异常");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isBadRequest());
    identity("admin","all","all");
    assertThat(logs.listPage("SLAB-COLLAB",null,null,null,null,1,10).total()).isEqualTo(3);
    assertThat(logs.listPage("SLAB-COLLAB","OFF_SHELF",null,null,null,1,10)
        .records().getFirst().getStandardReason()).isEqualTo("库存异常");
    assertThatThrownBy(() -> slabs.deleteFromManagement(99601L,null,null))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThatThrownBy(() -> slabs.removeById(99601L))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=99601",String.class)).isEqualTo("purged");
  }

  @ParameterizedTest
  @CsvSource({"false,10", "false,30", "true,30"})
  void supplyRestoresOnceRegardlessOfOldOperationsFlag(boolean previouslyDeleted, int newCost) throws Exception {
    fixture("selling", "selling", previouslyDeleted, 1L);
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO slab_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    jdbc.update("INSERT INTO suppliers (id,name,status,owner_scope,owner_id) VALUES (99609,'失效回归供应商','enabled','platform',0)");
    jdbc.update("INSERT INTO supplier_supply_type_links (supplier_id,supply_type_id) VALUES (99609,1)");
    jdbc.update("INSERT INTO slab_color_categories (id,name) VALUES (99609,'失效回归色系')");
    jdbc.update("INSERT INTO slab_colors (id,category_id,name) VALUES (99609,99609,'失效回归颜色')");
    jdbc.update("INSERT INTO slab_grades (id,code,name) VALUES (99609,'TEST','失效回归等级')");
    for (long mediaId : List.of(99701L, 99702L, 99703L)) {
      jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code,status) VALUES (?,UUID(),?,'image','image/png','supply-chain','active')", mediaId, "invalid-slab-" + mediaId);
    }
    jdbc.update("UPDATE slab_inventory SET supplier_id=99609,variety_id=(SELECT MIN(id) FROM slab_varieties),origin_id=(SELECT MIN(id) FROM slab_origins),texture_id=(SELECT MIN(id) FROM slab_textures),color_id=99609,grade_id=99609,length_mm=2000,width_mm=1800,thickness_mm=20,main_image_media_id=99701,scan_image_media_id=99702,design_image_media_id=99703,guide_price=20 WHERE id=99601");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99609,'失效价格级别',1,'enabled')");
    jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'失效价格配置',1.4,1,'enabled',false)");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES (99601,99609,'失效价格级别',9,10,90,'manual')");
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", "失效回归");
    assertThat(jdbc.queryForObject("SELECT operations_invalidated_snapshot FROM slab_inventory WHERE id=99601",String.class)).isNull();
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB,99601L,"recycle");
    identity("admin","all","all");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    assertThatThrownBy(() -> slabs.deleteFromManagement(99601L,null,null))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "warehouse");
    jdbc.update("UPDATE slab_inventory SET name='新的来源名称',guide_price_coefficient=2 WHERE id=99601");
    sqlSession.clearCache();
    if (newCost != 10) slabs.updateSourceCost(99601L, BigDecimal.valueOf(newCost));
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "selling");
    identity("admin", "all", "all");
    var current=slabs.visibleDetail(99601L);
    assertThat(current.isSourceUnavailable()).isFalse();
    assertThat(current.getName()).isEqualTo("新的来源名称");
    assertThat(current.getEffectiveStatus()).isEqualTo("selling");
    assertThat(current.getUpstreamStates()).isEmpty();
    BigDecimal expected = newCost != 10 ? BigDecimal.valueOf(newCost).multiply(new BigDecimal("1.4")) : new BigDecimal("90");
    assertThat(current.getMarkupPrices().stream().filter(price -> price.getStoreLevelId().equals(99609L)).findFirst().orElseThrow().getPrice()).isEqualByComparingTo(expected);
    var receipts = logs.listPage("SLAB-COLLAB","SOURCE_SHELF",null,null,null,1,10);
    assertThat(receipts.total()).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601 AND operation_type='SHELF'",Integer.class)).isOne();
  }

  @Test void frozenDetailsKeepOperationsOffShelfHistorySeparateFromSource() throws Exception {
    fixture("offShelf", "selling", false, 1L);
    jdbc.update("INSERT INTO slab_off_shelf_records (slab_id,business_client_code,standard_reason,off_shelved_at,off_shelved_by_name) VALUES (99601,'admin','运营原下架原因',NOW(),'运营操作人')");
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", null);
    identity("admin", "all", "all");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/slabs")).andExpect(jsonPath("$.data[?(@.id == 99601)]").isEmpty());
    jdbc.update("UPDATE slab_inventory SET source_status='selling' WHERE id=99601");
    sqlSession.clearCache();
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.offShelfRecords[0].standardReason").value("运营原下架原因"))
        .andExpect(jsonPath("$.data.sourceOffShelfRecords[0].standardReason").value("库存异常"));
    mvc.perform(get("/api/admin/slabs")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].offShelfRecords[0].standardReason").value("运营原下架原因"));
  }

  @Test void invalidatedAutomaticPricesIgnoreConfigurationSynchronization() {
    fixture("selling", "selling", false, 1L);
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99609,'冻结自动价格级别',1,'enabled')");
    jdbc.update("INSERT INTO slab_markup_configurations (id,store_level_id,name,price_coefficient,sort_order,status,legacy_seeded) VALUES (99609,99609,'冻结自动价格配置',2,1,'enabled',false)");
    jdbc.update("INSERT INTO slab_prices (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id) VALUES (99601,99609,'冻结自动价格级别',2,10,20,'auto',99609)");
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", null);
    jdbc.update("UPDATE slab_inventory SET cost_price=30 WHERE id=99601");
    identity("admin", "all", "all");
    SlabMarkupConfiguration changed = new SlabMarkupConfiguration();
    changed.setPriceCoefficient(new BigDecimal("3"));
    priceConfigurations.updateConfiguration(99609L, changed);
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=99601 AND store_level_id=99609", BigDecimal.class)).isEqualByComparingTo("90");
    assertThat(slabs.visibleDetail(99601L).getCostPrice()).isEqualByComparingTo("30");
  }

  @Test void sourceEditChangesSlabInformationAndOffShelfRequiresTheStatusAction() throws Exception {
    fixture("warehouse", "selling", false, 1L);
    for (long id : new long[]{99701L, 99702L, 99703L}) {
      jdbc.update("""
          INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code,status)
          VALUES (?,UUID(),?,'image','image/png','supply-chain','active')
          """, id, "slab-edit-" + id);
    }
    jdbc.update("""
        UPDATE slab_inventory SET main_image_media_id=99701,scan_image_media_id=99702,design_image_media_id=99703
        WHERE id=99601
        """);
    identity("supply-chain", "all", "supply-chain.slab-management.selling.edit", "supply-chain.slab-management.selling.off-shelf");
    String details = """
        "name":"调整后的大板","blockNo":"HL-COLLAB","serialNo":"SLAB-COLLAB","costPrice":10,
        "mainImageMediaId":99701,"scanImageMediaId":99702,"designImageMediaId":99703
        """;
    mvc.perform(put("/api/admin/slabs/99601").contentType("application/json")
        .content("{" + details + ",\"status\":\"warehouse\"}"))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("请在商品列表执行上架或下架"));
    assertThat(jdbc.queryForObject("SELECT name FROM slab_inventory WHERE id=99601", String.class)).isEqualTo("协同大板");
    mvc.perform(put("/api/admin/slabs/99601").contentType("application/json").content("{" + details + "}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("调整后的大板"))
        .andExpect(jsonPath("$.data.sourceStatus").value("selling"));
    mvc.perform(put("/api/admin/slabs/batch-status").contentType("application/json").content("""
        {"ids":[99601],"status":"warehouse","operation":"offShelf","reason":"库存异常"}
        """)).andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=99601", String.class)).isEqualTo("warehouse");
    assertThat(jdbc.queryForList("""
        SELECT operation_type FROM slab_operation_logs WHERE slab_id=99601 AND business_client_code='supply-chain' ORDER BY id
        """, String.class)).containsExactly("UPDATE", "OFF_SHELF");
  }

  @Test void sourceOnlyRecordDoesNotCreateOperationsOrOperationsLogs() {
    fixture("warehouse", "selling", true, 1L);
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", null);
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "recycle");
    slabs.removeById(99601L);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601 AND business_client_code='admin'", Integer.class)).isZero();
  }

  @Test void restoreToSourceWarehouseKeepsOperationsBlockedAndStateUnchanged() throws Exception {
    fixture("offShelf", "offShelf", false, 1L);
    identity("supply-chain", "all", "all");
    identity("admin", "all", "all");
    assertThat(logs.listPage("SLAB-COLLAB", null, null, null, null, 1, 10).total()).isZero();
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isForbidden());
    identity("supply-chain", "all", "all");
    mvc.perform(get("/api/admin/slabs/99601")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.upstreamStates").isEmpty())
        .andExpect(jsonPath("$.data.effectiveStatus").value("warehouse"));
  }

  @Test void sourceDeletionKeepsSubmittedReasonInBothLogs() {
    fixture("warehouse", "warehouse", false, 1L);
    identity("supply-chain", "all", "all");
    slabs.deleteFromManagement(99601L, "图片不清晰", "请重新采集扫描图");
    assertThat(jdbc.queryForList("SELECT standard_reason FROM slab_operation_logs WHERE slab_id=99601 ORDER BY id", String.class))
        .containsExactly("图片不清晰");
    assertThat(jdbc.queryForList("SELECT detail_reason FROM slab_operation_logs WHERE slab_id=99601 ORDER BY id", String.class))
        .containsExactly("请重新采集扫描图");
  }

  @Test void invalidRepeatDoesNotDuplicateLogs() {
    fixture("selling", "selling", false, 1L);
    identity("supply-chain", "all", "all");
    lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", null);
    assertThatThrownBy(() -> lifecycle.sourceTransition(ProductLifecycleService.Kind.SLAB, 99601L, "offShelf", "库存异常", null))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601", Integer.class)).isOne();
  }
  @Test void sourceShelfValidatesExistingSupplyChainMediaWithoutTreatingItAsANewUpload() {
    fixture("warehouse", "warehouse", false, 1L);
    identity("supply-chain", "all", "all");
    for (long id : List.of(99701L, 99702L, 99703L)) {
      jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code,status) VALUES (?,UUID(),?,'image','image/png','supply-chain','active')", id, "slab-shelf-test-" + id);
    }
    jdbc.update("UPDATE slab_inventory SET main_image_media_id=99701,scan_image_media_id=99702,design_image_media_id=99703 WHERE id=99601");
    // Media validation must pass and reach the independent required business fields check.
    assertThatThrownBy(() -> slabs.updateStatuses(List.of(99601L), "selling", null, null))
        .isInstanceOf(IllegalArgumentException.class).hasMessage("请完善大板基础信息后再上架");
    jdbc.update("UPDATE media_assets SET status='deleted' WHERE id=99701");
    sqlSession.clearCache();
    assertThatThrownBy(() -> slabs.updateStatuses(List.of(99601L), "selling", null, null))
        .isInstanceOf(IllegalArgumentException.class).hasMessage("媒体资源不存在");
    jdbc.update("UPDATE media_assets SET status='active',media_type='video' WHERE id=99701");
    sqlSession.clearCache();
    assertThatThrownBy(() -> slabs.updateStatuses(List.of(99601L), "selling", null, null))
        .isInstanceOf(IllegalArgumentException.class).hasMessage("媒体文件类型不正确");
  }

  @Test void actionCheckUsesActualPermissionsAndStateWithoutChangingDataOrWritingLogs() throws Exception {
    fixture("selling", "selling", false, 1L);
    identity("admin", "all", "admin.slab-management.selling.view");
    String body = "{\"ids\":[99601],\"action\":\"offShelf\"}";
    mvc.perform(post("/api/admin/slabs/action-check").contentType("application/json").content(body))
        .andExpect(status().isForbidden());
    identity("admin", "all", "admin.slab-management.selling.off-shelf");
    mvc.perform(post("/api/admin/slabs/action-check").contentType("application/json").content(body))
        .andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT status FROM slab_inventory WHERE id=99601", String.class)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601", Integer.class)).isZero();
    jdbc.update("UPDATE slab_inventory SET source_status='recycle' WHERE id=99601");
    sqlSession.clearCache();
    mvc.perform(post("/api/admin/slabs/action-check").contentType("application/json").content(body))
        .andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601",Integer.class)).isZero();
  }

  @ParameterizedTest
  @ValueSource(strings = {"admin", "supply-chain"})
  void sellingDeletionRequiresItsNewPermissionAndDoesNotInheritLegacyDelete(String client) throws Exception {
    fixture("selling", "selling", false, 1L);
    String module = ("supply-chain".equals(client) ? "supply-chain." : "admin.") + "slab-management";
    for (String old : List.of(module + ".delete", module + ".off-shelf.delete")) {
      identity(client, "all", module + ".selling.view", old);
      mvc.perform(post("/api/admin/slabs/action-check").contentType("application/json").content("{\"ids\":[99601],\"action\":\"delete\"}"))
          .andExpect(status().isForbidden());
      mvc.perform(post("/api/admin/slabs/99601/delete").contentType("application/json").content("{}"))
          .andExpect(status().isForbidden());
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601", Integer.class)).isZero();
    identity(client, "all", module + ".selling.view", module + ".selling.delete");
    mvc.perform(post("/api/admin/slabs/99601/delete").contentType("application/json").content("{}"))
        .andExpect("admin".equals(client) ? status().isForbidden() : status().isOk());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601 AND business_client_code=? AND operation_type='DELETE_TO_RECYCLE' AND before_status='selling' AND after_status='recycle'", Integer.class, client)).isEqualTo("admin".equals(client) ? 0 : 1);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=99601 AND operation_type='OFF_SHELF'", Integer.class)).isZero();
  }

}

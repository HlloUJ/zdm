package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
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
class StoreAccessoryProductServiceTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("store_accessory_test").withUsername("zdm_admin").withPassword("zdm_admin_pwd");
  @Autowired private CatalogSpecChanges specChanges;
  private static final CatalogSpecChanges.Kind KIND = CatalogSpecChanges.Kind.ACCESSORY;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private StoreAccessoryProductService products;
  @Autowired private StorePriceRuleService priceRules;
  @Autowired private com.zdm.platform.store.StoreCategoryService storeCategories;
  @Autowired private AccessoryLifecycleService lifecycle;
  @Autowired private AccessoryProductService accessoryProducts;
  @Autowired private AccessorySupplyEditAuditService supplyEditAudit;
  @Autowired private com.zdm.platform.common.StoreLevelPricingDirectory pricingLevels;
  @Autowired private AccessoryOperationLogService accessoryLogs;
  @Autowired private MockMvc mvc;
  @Autowired private StoreAccessorySelectionSnapshot selectionSnapshots;
  @Autowired private org.mybatis.spring.SqlSessionTemplate sqlSession;

  @DynamicPropertySource
  static void datasource(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }

  @AfterEach
  void clearIdentity() {
    SecurityContextHolder.clearContext();
  }

  @Test
  @Transactional
  void downShelfEndpointsRequireActionPermissionAndPersistWarehouse() throws Exception {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99791,1,'下架接口门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products(id,name,total_stock,status,source_status,operations_deleted) VALUES(99791,'下架接口配件',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO store_accessory_products(tenant_id,store_id,accessory_product_id,status,selected_by_account_id,edit_version) VALUES(1,99791,99791,'selling',1,UUID())");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99791,99791,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99791,99791,99791);
    jdbc.update("INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES(99791,99791,99791,30,'manual',1)");
    var version = jdbc.queryForObject("SELECT edit_version FROM store_accessory_products WHERE store_id=99791 AND accessory_product_id=99791",String.class);
    for (boolean batch : List.of(false, true)) {
      jdbc.update("UPDATE store_accessory_products SET status='selling' WHERE accessory_product_id=99791");
      String path = "/api/admin/store-accessory-products/" + (batch ? "status/batch" : "99791/status");
      String body = (batch ? "{\"ids\":[99791],\"editVersions\":{\"99791\":\""+version+"\"}," : "{")
          + "\"target\":\"warehouse\",\"operation\":\"offShelf\",\"reason\":\"商品信息调整\",\"detail\":\"更新图片\"}";
      identityWithPermissions(99791L, "store.accessory-management.warehouse.restore");
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path).header("X-Edit-Version",version)
          .contentType("application/json").content(body)).andExpect(status().isForbidden());
      identityWithPermissions(99791L, "store.accessory-management.selling." + (batch ? "batch-" : "") + "off-shelf");
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path).header("X-Edit-Version",version)
          .contentType("application/json").content(body.replace("\"warehouse\"", "\"offShelf\"")))
          .andExpect(status().isBadRequest());
      int logsBefore = jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=99791", Integer.class);
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path).header("X-Edit-Version",version)
          .contentType("application/json").content(body)).andExpect(status().isOk())
          .andExpect(jsonPath(batch ? "$.data[0].status" : "$.data.status").value("warehouse"))
          .andExpect(jsonPath(batch ? "$.data[0].warehouseEntryReason" : "$.data.warehouseEntryReason").value("商品信息调整"))
          .andExpect(jsonPath(batch ? "$.data[0].warehouseEntryType" : "$.data.warehouseEntryType").value("offShelf"));
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=99791", Integer.class)).isEqualTo(logsBefore + 1);
      assertThat(jdbc.queryForObject("SELECT operation_type FROM store_accessory_operation_logs WHERE accessory_product_id=99791 ORDER BY id DESC LIMIT 1", String.class)).isEqualTo("OFF_SHELF");
      assertThat(jdbc.queryForObject("SELECT after_status FROM store_accessory_operation_logs WHERE accessory_product_id=99791 ORDER BY id DESC LIMIT 1", String.class)).isEqualTo("warehouse");
    }
  }

  @Autowired private AccessoryStateActivityService stateActivities;

  @Test
  @Transactional
  void statusResponseImmediatelyMatchesPersistedActorAndTime() {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99941,1,'状态测试店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(99941,'状态测试商品','state-store-test',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(99941,'状态价格级别',1)");
    jdbc.update("UPDATE stores SET store_level_id=99941 WHERE id=99941");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99941,99941,'规格',2,10)");
    jdbc.update("INSERT INTO accessory_product_prices(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(99941,99941,'规格',99941,'状态价格级别',2,10,20,'manual')");
    jdbc.update("INSERT INTO accessory_product_guide_prices(accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price) VALUES(99941,99941,'规格',3,10,30)");
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(99941,99941,'accessory','状态分类')");
    identity(99941L);
    var selected=products.select(List.of(99941L)).getFirst();
    assertThat(selected.warehouseEntryType()).isEqualTo("productCenterSelect");
    assertThat(jdbc.queryForObject("""
        SELECT operation_summary FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='SELECT'
        """, String.class, selected.productId())).isEqualTo("从选品中心挑选放入本店仓库");
    jdbc.update("UPDATE product_state_activity SET warehouse_entry_type='firstEntry' WHERE kind='store-accessory' AND business_client_code='store' AND record_id=?", selected.productId());
    assertThat(products.detail(selected.productId()).warehouseEntryType()).isEqualTo("productCenterSelect");
    assertThat(jdbc.queryForObject("SELECT warehouse_entry_type FROM product_state_activity WHERE kind='store-accessory' AND business_client_code='store' AND record_id=?", String.class, selected.productId())).isEqualTo("firstEntry");
    var validSku = new StoreAccessoryProductService.SalePriceInput(99941L, new BigDecimal("40"), "manual", new BigDecimal("2"));
    assertThatThrownBy(() -> products.saveEdit(selected.productId(), null, List.of(validSku)))
        .isInstanceOfSatisfying(com.zdm.platform.common.FieldValidationException.class,
            error -> assertThat(error.field()).isEqualTo("storeCategoryId"));
    var invalidSku = new StoreAccessoryProductService.SalePriceInput(99941L, new BigDecimal("-1"), "manual", new BigDecimal("2"));
    assertThatThrownBy(() -> products.saveEdit(selected.productId(), 99941L, List.of(invalidSku)))
        .isInstanceOfSatisfying(com.zdm.platform.common.FieldValidationException.class,
            error -> assertThat(error.field()).isEqualTo("skus.99941.salePrice"));
    products.saveEdit(selected.productId(), 99941L, List.of(validSku));
    for (String target : List.of("selling", "offShelf", "recycle", "warehouse")) {
      var response=products.changeStatus(selected.productId(),target,"商品暂停售卖",null);
      assertThat(response.stateOperatorName()).isNotBlank();
      assertThat(response.stateOperatedAt()).isNotNull();
      assertThat(response.effectiveStatus()).isEqualTo("offShelf".equals(target) ? "warehouse" : target);
      var refreshed=products.detail(selected.productId());
      assertThat(response.stateOperatorName()).isEqualTo(refreshed.stateOperatorName());
      assertThat(response.stateOperatedAt()).isEqualTo(refreshed.stateOperatedAt());
      assertThat(response.createdAt()).isEqualTo(selected.createdAt());
      if ("offShelf".equals(target)) { assertThat(response.warehouseEntryType()).isEqualTo("offShelf"); assertThat(response.warehouseEntryReason()).isEqualTo("商品暂停售卖"); }
      if ("warehouse".equals(target)) { assertThat(response.warehouseEntryType()).isEqualTo("recycleRestore"); assertThat(response.warehouseEntryReason()).isNull(); assertThat(response.warehouseEntryDetail()).isNull(); }
    }
  }
  @Test
  @Transactional
  void stateActivityKeepsCreationAndFreezesAutomaticSoldOutTime() {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99941,1,'状态测试店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(99941,'状态测试商品','state-store-test',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99941,99941,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99941,99941,99941);
    identity(99941L);
    var selected=products.select(List.of(99941L)).getFirst();
    assertThat(selected.stateOperatedAt()).isNotNull();
    var created=selected.createdAt();
    jdbc.update("UPDATE store_accessory_products SET status='selling' WHERE accessory_product_id=?",selected.productId());
    jdbc.update("INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES(99941,99941,99941,30,'manual',1)");
    stateActivities.recordStore("store-accessory",99941L,selected.productId(),"warehouse","selling",1L,"store",null,null,null);
    var local = products.detail(selected.productId());
    ProductStockState.ACCESSORY.changing(jdbc, 99941L, 2, 0);
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=99941");
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE id=99941");
    var sold = products.detail(selected.productId());
    assertThat(sold.effectiveStatus()).isEqualTo("soldOut");
    assertThat(sold.localStatus()).isEqualTo("selling");
    assertThat(sold.upstreamStates()).isEqualTo(local.upstreamStates());
    jdbc.update("UPDATE accessory_products SET source_status='recycle',status='warehouse' WHERE id=99941");
    assertThat(products.detail(selected.productId()).upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","recycle"));
    ProductStockState.ACCESSORY.changing(jdbc, 99941L, 0, 2);
    jdbc.update("UPDATE accessory_products SET total_stock=2 WHERE id=99941");
    jdbc.update("UPDATE accessory_products SET source_status='selling' WHERE id=99941");
    jdbc.update("UPDATE accessory_product_variants SET stock=2 WHERE id=99941");
    var recovered = products.detail(selected.productId());
    assertThat(recovered.effectiveStatus()).isEqualTo("selling");
    assertThat(recovered.stateOperatedAt()).isEqualTo(local.stateOperatedAt());
    assertThat(recovered.createdAt()).isEqualTo(created);
    assertThat(recovered.upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","selling"));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='SOLD_OUT'", Long.class, selected.productId())).isZero();
  }

  @Test
  @Transactional
  void businessCreatorFollowsAccountRenameWhileSelectionLogKeepsHistoricalName() throws Exception {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99931,1,'创建人测试店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(99931,'创建人测试商品','creator-test-product',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99931,99931,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99931,99931,99931);
    identity(99931L);
    var selected = products.select(List.of(99931L)).getFirst();
    assertThat(jdbc.queryForObject("SELECT selected_by_account_id FROM store_accessory_products WHERE accessory_product_id=?", Long.class, selected.productId())).isEqualTo(1L);
    String historicalName = jdbc.queryForObject("SELECT operator_name FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='SELECT'", String.class, selected.productId());
    assertThat(historicalName).isEqualTo("门店测试员工");
    jdbc.update("UPDATE accounts SET display_name='创建人改名后' WHERE id=1");
    assertThat(products.detail(selected.productId()).createdByName()).isEqualTo("创建人改名后");
    assertThat(products.list()).filteredOn(item -> item.productId().equals(selected.productId()))
        .allSatisfy(item -> assertThat(item.createdByName()).isEqualTo("创建人改名后"));
    assertThat(jdbc.queryForObject("SELECT operator_name FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='SELECT'", String.class, selected.productId())).isEqualTo(historicalName);
    // Creator ownership belongs to the business record even when the SELECT log is absent.
    jdbc.update("DELETE FROM store_accessory_operation_logs WHERE accessory_product_id=?", selected.productId());
    assertThat(products.detail(selected.productId()).createdByName()).isEqualTo("创建人改名后");
  }

  @Test
  @Transactional
  void poolPricesAndReadOnlyDetailsUseOnlyCurrentStoreLevel() throws Exception {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99751,'商品中心甲级',1),(99752,'商品中心乙级',2)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) "
        + "VALUES (99751,1,'商品中心甲店','cityPartner',99751,'enabled'),"
        + "(99752,1,'商品中心乙店','cityPartner',99752,'enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,sku,total_stock,status,source_status,operations_deleted) "
        + "VALUES (99751,'商品中心商品','pool-price-test',5,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) "
        + "VALUES (99751,99751,'规格 A',2,17),(99752,99751,'规格 B',3,19)");
    jdbc.update("INSERT INTO accessory_product_prices "
        + "(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) "
        + "VALUES (99751,99751,'规格 A',99751,'商品中心甲级',1,17,100,'manual'),"
        + "(99751,99752,'规格 B',99751,'商品中心甲级',1,19,120,'manual'),"
        + "(99751,99751,'规格 A',99752,'商品中心乙级',1,17,200,'manual')");
    jdbc.update("INSERT INTO accessory_product_guide_prices "
        + "(accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price) "
        + "VALUES (99751,99751,'规格 A',1,17,300),(99751,99752,'规格 B',1,19,350)");
    jdbc.update("INSERT INTO product_categories (id,name,scope,parent_id) VALUES "
        + "(99751,'商品中心测试家具','accessory',NULL),(99752,'桌椅','accessory',99751),(99753,'餐桌','accessory',99752)");
    jdbc.update("UPDATE accessory_products SET category_id=99753 WHERE id=99751");
    jdbc.update("INSERT INTO product_attributes (id,name,scope,value_type,attribute_role) VALUES "
        + "(99751,'销售纹理','shared','text','sales'),(99752,'表面工艺','accessory','text','sales')");
    jdbc.update("UPDATE accessory_product_variants SET sales_attributes=JSON_OBJECT("
        + "'attribute_99751','纹理 A','attribute_99752','光面') WHERE id=99751");
    jdbc.update("INSERT INTO product_categories (id,name,scope,status,tenant_id) VALUES "
        + "(99754,'停用分类','accessory','disabled',NULL),(99755,'门店私有分类','accessory','enabled',1),"
        + "(99756,'大板分类','slab','enabled',NULL),(99757,'已删除分类','accessory','enabled',NULL)");
    jdbc.update("DELETE FROM product_categories WHERE id=99757");
    identityWithPermissions(99751L, "store.accessory-management.warehouse.view");
    mvc.perform(get("/api/admin/store-accessory-products/categories"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data[?(@.id == 99753)].name").value(org.hamcrest.Matchers.hasItem("餐桌")))
        .andExpect(jsonPath("$.data[?(@.id == 99754)]").isEmpty())
        .andExpect(jsonPath("$.data[?(@.id == 99755)]").isEmpty())
        .andExpect(jsonPath("$.data[?(@.id == 99756)]").isEmpty())
        .andExpect(jsonPath("$.data[?(@.id == 99757)]").isEmpty());
    identityWithPermissions(99751L);
    mvc.perform(get("/api/admin/store-accessory-products/categories"))
        .andExpect(status().isForbidden());
    identityWithPermissions(99751L, "store.accessory-management.select");
    mvc.perform(get("/api/admin/store-accessory-products/pool-categories"))
        .andExpect(status().isOk());
    assertThat(products.poolCategories()).filteredOn(item -> item.id() == 99753L)
        .singleElement().satisfies(item -> {
          assertThat(item.parentId()).isEqualTo(99752L);
          assertThat(item.name()).isEqualTo("餐桌");
        });
    var candidate = products.pool().stream().filter(item -> item.id() == 99751L).findFirst().orElseThrow();
    assertThat(candidate.storeLevelName()).isEqualTo("商品中心甲级");
    assertThat(candidate.guidePriceMin()).isEqualByComparingTo("300");
    assertThat(candidate.guidePriceMax()).isEqualByComparingTo("350");
    assertThat(candidate.partnerPriceMin()).isEqualByComparingTo("100");
    assertThat(candidate.partnerPriceMax()).isEqualByComparingTo("120");
    mvc.perform(get("/api/admin/store-accessory-products/pool/99751?storeId=99752&storeLevelId=99752"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.categoryName").value("商品中心测试家具 / 桌椅 / 餐桌"))
        .andExpect(jsonPath("$.data.storeLevelName").value("商品中心甲级"))
        .andExpect(jsonPath("$.data.attributeNames.attribute_99751").value("销售纹理"))
        .andExpect(jsonPath("$.data.attributeNames.attribute_99752").value("表面工艺"))
        .andExpect(jsonPath("$.data.skus[0].partnerPrice").value(100))
        .andExpect(jsonPath("$.data.skus[0].guidePrice").value(300))
        .andExpect(jsonPath("$.data.skus[0].costPrice").doesNotExist())
        .andExpect(jsonPath("$.data.skus[0].priceCoefficient").doesNotExist())
        .andExpect(jsonPath("$.data.markupPrices").doesNotExist());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_products WHERE accessory_product_id=99751", Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=99751", Long.class)).isZero();

    identityWithPermissions(99752L, "store.accessory-management.select");
    mvc.perform(get("/api/admin/store-accessory-products/pool/99751"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.storeLevelName").value("商品中心乙级"))
        .andExpect(jsonPath("$.data.skus[0].partnerPrice").value(200))
        .andExpect(jsonPath("$.data.skus[1].partnerPrice").isEmpty());
    jdbc.update("UPDATE store_levels SET name='商品中心新级别名' WHERE id=99752");
    assertThat(products.poolDetail(99751L).storeLevelName()).isEqualTo("商品中心新级别名");
    assertThat(products.pool()).filteredOn(item -> item.id() == 99751L)
        .allSatisfy(item -> assertThat(item.storeLevelName()).isEqualTo("商品中心新级别名"));
    jdbc.update("UPDATE stores SET store_level_id=NULL WHERE id=99752");
    assertThat(products.poolDetail(99751L).storeLevelName()).isNull();
    assertThat(products.pool()).filteredOn(item -> item.id() == 99751L)
        .allSatisfy(item -> assertThat(item.storeLevelName()).isNull());
    assertThat(products.poolDetail(99751L).skus()).allSatisfy(sku -> assertThat(sku.partnerPrice()).isNull());
    identityWithPermissions(99752L, "store.accessory-management.warehouse.view");
    mvc.perform(get("/api/admin/store-accessory-products/pool/99751")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/store-accessory-products/pool-categories")).andExpect(status().isForbidden());
    upstreamIdentity("supply-chain");
    assertThatThrownBy(() -> products.listCategories()).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThatThrownBy(() -> products.poolCategories()).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThatThrownBy(() -> products.poolDetail(99751L)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    identityWithPermissions(99751L, "store.accessory-management.select");
    jdbc.update("UPDATE accessory_products SET detail='<p>挑选时图文</p>' WHERE id=99751");
    jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code) VALUES "
        + "(99751,UUID(),'store-snapshot-image','image','image/png','supply-chain'),"
        + "(99752,UUID(),'store-snapshot-video','video','video/mp4','supply-chain')");
    jdbc.update("INSERT INTO media_references (media_id,business_domain,business_id,field_key,owner_client_code) VALUES "
        + "(99751,'ACCESSORY_PRODUCT',99751,'mainImage','supply-chain'),"
        + "(99752,'ACCESSORY_PRODUCT',99751,'video','supply-chain')");
    var json = new com.fasterxml.jackson.databind.ObjectMapper();
    assertThat(json.writeValueAsString(products.pool())).doesNotContain("supplier");
    assertThat(json.writeValueAsString(products.poolDetail(99751L))).doesNotContain("supplier");
    var selectedProduct = products.select(List.of(99751L)).getFirst();
    assertThat(selectedProduct.createdByName()).isEqualTo(jdbc.queryForObject("SELECT display_name FROM accounts WHERE id=1", String.class));
    assertThat(selectedProduct.createdAt()).isNotNull().isEqualTo(jdbc.queryForObject(
        "SELECT created_at FROM store_accessory_products WHERE accessory_product_id=?", java.time.LocalDateTime.class, selectedProduct.productId()));
    var listedProduct = products.list().stream().filter(item -> item.productId().equals(selectedProduct.productId())).findFirst().orElseThrow();
    assertThat(listedProduct.createdByName()).isEqualTo(jdbc.queryForObject("SELECT display_name FROM accounts WHERE id=1", String.class));
    assertThat(listedProduct.createdAt()).isEqualTo(selectedProduct.createdAt());
    var viewJson = new com.fasterxml.jackson.databind.ObjectMapper().findAndRegisterModules();
    assertThat(viewJson.writeValueAsString(selectedProduct)).doesNotContain("supplier");
    assertThat(viewJson.writeValueAsString(products.list())).doesNotContain("supplier");
    Long logId = jdbc.queryForObject("SELECT id FROM store_accessory_operation_logs WHERE accessory_product_id=99751 AND operation_type='SELECT'", Long.class);
    String captured = jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE id=?", String.class, logId);
    var snapshot = new com.fasterxml.jackson.databind.ObjectMapper().readTree(captured);
    assertThat(snapshot.path("商品名称").asText()).isEqualTo("商品中心商品");
    assertThat(snapshot.path("商品分类").asText()).isEqualTo("商品中心测试家具 / 桌椅 / 餐桌");
    assertThat(snapshot.path("销售属性名称").path("attribute_99751").asText()).isEqualTo("销售纹理");
    assertThat(snapshot.path("销售规格").get(0).path("stock").asInt()).isEqualTo(2);
    assertThat(snapshot.path("指导价").get(0).path("price").decimalValue()).isEqualByComparingTo("300");
    assertThat(snapshot.path("层级价格").get(0).path("price").decimalValue()).isEqualByComparingTo("100");
    assertThat(snapshot.path("层级价格")).hasSize(2);
    assertThat(captured).doesNotContain("costPrice", "cost_price", "priceCoefficient", "商品中心乙级", "供应商", "supplier");
    assertThat(snapshot.path("宝贝详情").asText()).isEqualTo("<p>挑选时图文</p>");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM media_references WHERE business_domain='STORE_ACCESSORY_PRODUCT_LOG' AND business_id=? AND reference_kind='HISTORY'", Long.class, logId)).isEqualTo(2);
    jdbc.update("UPDATE accessory_products SET name='后来改名',detail='后来详情' WHERE id=99751");
    jdbc.update("UPDATE product_categories SET name='后来分类' WHERE id=99753");
    jdbc.update("UPDATE product_attributes SET name='后来属性' WHERE id=99751");
    jdbc.update("UPDATE store_levels SET name='后来级别' WHERE id=99751");
    jdbc.update("UPDATE accessory_product_prices SET price=999 WHERE accessory_product_id=99751");
    jdbc.update("DELETE FROM media_references WHERE business_domain='ACCESSORY_PRODUCT' AND business_id=99751");
    String historical = products.logDetail(logId).changeDetails();
    assertThat(historical).contains("商品中心商品", "商品中心甲级", "餐桌", "销售纹理", "挑选时图文")
        .doesNotContain("后来", "999", "costPrice", "priceCoefficient");
    assertThat(jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE id=?", String.class, logId)).isEqualTo(captured);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM media_references WHERE business_domain='STORE_ACCESSORY_PRODUCT_LOG' AND business_id=?", Long.class, logId)).isEqualTo(2);
    jdbc.update("UPDATE store_accessory_operation_logs SET change_details=JSON_SET(change_details, '$.供应商', '历史供应商', '$.supplierId', 777) WHERE id=?", logId);
    assertThat(products.logDetail(logId).changeDetails()).doesNotContain("供应商", "supplier", "历史供应商");
    assertThat(products.logs().stream().filter(item -> item.id().equals(logId)).findFirst().orElseThrow().changeDetails())
        .doesNotContain("供应商", "supplier", "历史供应商");
    assertThat(products.logPage(null, null, null, null, null, 1, 10).records().stream()
        .filter(item -> item.id().equals(logId)).findFirst().orElseThrow().changeDetails())
        .doesNotContain("供应商", "supplier", "历史供应商");
    assertThat(jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE id=?", String.class, logId))
        .contains("历史供应商");
    identityWithPermissions(99752L, "store.accessory-management.operation-log.view");
    assertThatThrownBy(() -> products.logDetail(logId)).isInstanceOf(IllegalArgumentException.class);
    identityWithPermissions(99751L, "store.accessory-management.select");
    assertThatThrownBy(() -> products.poolDetail(99751L)).isInstanceOf(IllegalArgumentException.class);
    identityWithPermissions(99752L, "store.accessory-management.select");
    assertThat(products.poolDetail(99751L).id()).isEqualTo(99751L);
    jdbc.update("UPDATE accessory_products SET source_status='warehouse' WHERE id=99751");
    assertThatThrownBy(() -> products.poolDetail(99751L)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void poolQueriesStayBoundedAsProductsGrow() {
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,status) VALUES (99871,1,'商品池测试门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,total_stock,status,source_status,operations_deleted) "
        + "VALUES (99871,'候选商品一',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99871,99871,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99871,99871,99871);
    identity(99871L);

    sqlSession.clearCache();
    long beforeOne = selectCount();
    assertThat(products.pool()).extracting(StoreAccessoryProductService.PoolProduct::id).contains(99871L);
    long one = selectCount() - beforeOne;

    jdbc.update("INSERT INTO accessory_products (id,name,total_stock,status,source_status,operations_deleted) "
        + "VALUES (99872,'候选商品二',2,'selling','selling',FALSE),"
        + "(99873,'候选商品三',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99872,99872,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99871,99872,99871);
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99873,99873,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99871,99873,99871);
    sqlSession.clearCache();
    long beforeThree = selectCount();
    assertThat(products.pool()).extracting(StoreAccessoryProductService.PoolProduct::id)
        .contains(99871L, 99872L, 99873L);
    long three = selectCount() - beforeThree;

    System.out.printf("store accessory pool SELECT count: one=%d, three=%d%n", one, three);
    assertThat(three).withFailMessage("pool SELECT count: one=%d, three=%d", one, three)
        .isLessThanOrEqualTo(one + 2);
  }

  @Test
  @Transactional
  void listUsesBoundedQueriesAndMatchesIndividualDetails() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99861,'列表测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) "
        + "VALUES (99861,1,'列表测试门店','cityPartner',99861,'enabled')");
    jdbc.update("INSERT INTO roles (id,tenant_id,store_id,client_code,name,code,status) "
        + "VALUES (99861,1,99861,'admin','列表角色','STORE_LIST_TEST','enabled')");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id) "
        + "VALUES (99861,'列表供应商','platform',0)");
    jdbc.update("INSERT INTO product_categories (id,name,scope) VALUES (99861,'列表分类','accessory')");
    jdbc.update("INSERT INTO product_categories (id,name,scope,parent_id) VALUES (99860,'上级分类','accessory',NULL)");
    jdbc.update("UPDATE product_categories SET parent_id=99860 WHERE id=99861");
    jdbc.update("INSERT INTO product_attributes (id,name,scope,value_type,attribute_role) VALUES (99861,'销售纹理','shared','text','sales')");
    insertListProduct(99861L);
    jdbc.update("UPDATE accessory_product_variants SET sales_attributes=JSON_OBJECT('attribute_99861','纹理 A') WHERE accessory_product_id=99861");
    identity(99861L);

    sqlSession.clearCache();
    long beforeOne = selectCount();
    var oneProduct = products.list();
    long one = selectCount() - beforeOne;
    assertThat(oneProduct).hasSize(1);
    assertThat(oneProduct.getFirst().categoryName()).isEqualTo("上级分类 / 列表分类");
    assertThat(oneProduct.getFirst().storeLevelName()).isEqualTo("列表测试级别");
    assertThat(oneProduct.getFirst().attributeNames()).containsEntry("attribute_99861", "销售纹理");
    assertThat(oneProduct.getFirst()).isEqualTo(products.detail(99861L));

    insertListProduct(99862L);
    insertListProduct(99863L);
    jdbc.update("INSERT INTO store_accessory_sale_prices (store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES (99861,99862,99872,75,'manual',1)");
    sqlSession.clearCache();
    long beforeThree = selectCount();
    var threeProducts = products.list();
    long three = selectCount() - beforeThree;
    assertThat(threeProducts).hasSize(3);
    for (var product : threeProducts) {
      assertThat(product).isEqualTo(products.detail(product.productId()));
    }
    System.out.printf("store accessory list SELECT count: one=%d, three=%d%n", one, three);
    assertThat(three).withFailMessage("store list SELECT count: one=%d, three=%d", one, three)
        .isLessThanOrEqualTo(one + 2);
  }

  private void insertListProduct(long id) {
    long skuId = id + 10;
    jdbc.update("INSERT INTO accessory_products "
        + "(id,name,sku,supplier_id,category_id,total_stock,status,source_status,operations_deleted) "
        + "VALUES (?,'列表商品',?,99861,99861,2,'selling','selling',FALSE)", id, "list-" + id);
    jdbc.update("INSERT INTO accessory_product_variants "
        + "(id,accessory_product_id,variant_label,stock,cost_price) "
        + "VALUES (?,?,'规格 A',2,60)", skuId, id);
    jdbc.update("INSERT INTO accessory_product_prices "
        + "(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,"
        + "price_coefficient,cost_price,price,price_source) "
        + "VALUES (?,?,'规格 A',99861,'列表测试级别',1,60,100,'manual')", id, skuId);
    jdbc.update("INSERT INTO accessory_product_guide_prices "
        + "(accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price) "
        + "VALUES (?,?,'规格 A',1,60,150)", id, skuId);
    jdbc.update("INSERT INTO store_accessory_products "
        + "(tenant_id,store_id,accessory_product_id,status,selected_by_account_id,edit_version) "
        + "VALUES (1,99861,?,'warehouse',1,UUID())", id);
  }

  private long selectCount() {
    return jdbc.queryForObject("SHOW SESSION STATUS LIKE 'Com_select'", (row, index) -> row.getLong("Value"));
  }

  @Test
  @Transactional
  void upstreamChangesPreserveLocalDetailPermissions() throws Exception {
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,status) VALUES (99861,1,'详情权限门店','cityPartner','enabled'),(99862,1,'其他门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,total_stock,status,source_status,operations_deleted) VALUES (99861,'详情权限商品',1,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO store_accessory_products (tenant_id,store_id,accessory_product_id,status,selected_by_account_id,edit_version) VALUES (1,99861,99861,'warehouse',1,UUID())");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99861,99861,'在售规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99861,99861,99861);
    jdbc.update("INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES(99861,99861,99861,30,'manual',1)");
    for (String tab : List.of("warehouse", "selling", "soldOut", "recycle")) {
      String scope = switch (tab) {
        case "offShelf" -> "off-shelf";
        case "soldOut" -> "sold-out";
        default -> tab;
      };
      jdbc.update("UPDATE store_accessory_products SET status=? WHERE accessory_product_id=99861",
          "soldOut".equals(tab) ? "selling" : tab);
      jdbc.update("UPDATE accessory_products SET total_stock=? WHERE id=99861", "soldOut".equals(tab) ? 0 : 1);
      jdbc.update("UPDATE accessory_product_variants SET stock=? WHERE id=99861", "soldOut".equals(tab) ? 0 : 1);
      for (String upstream : List.of("source_status", "status")) {
        jdbc.update("UPDATE accessory_products SET status='selling',source_status='selling' WHERE id=99861");
        if ("source_status".equals(upstream)) {
          jdbc.update("UPDATE accessory_products SET source_status='warehouse',source_block_reason='OFF_SHELF' WHERE id=99861");
        } else {
          jdbc.update("UPDATE accessory_products SET status='warehouse' WHERE id=99861");
        }
        String effectiveScope = "source_status".equals(upstream) && "selling".equals(scope) ? "warehouse" : scope;
        identityWithPermissions(99861L, "store.accessory-management." + effectiveScope + ".view");
        mvc.perform(get("/api/admin/store-accessory-products/99861")).andExpect(status().isForbidden());
        String grant = List.of("warehouse","selling").contains(tab) ? "edit" : "detail";
        identityWithPermissions(99861L, "store.accessory-management." + effectiveScope + ".view",
            "store.accessory-management." + effectiveScope + "." + grant);
        mvc.perform(get("/api/admin/store-accessory-products/99861")).andExpect(status().isOk())
            .andExpect(jsonPath("$.data.sourceUnavailable").value("source_status".equals(upstream) || "soldOut".equals(tab)));
        identityWithPermissions(99861L, "store.accessory-management.operation-log.view");
        mvc.perform(get("/api/admin/store-accessory-products/99861")).andExpect(status().isForbidden());
      }
      jdbc.update("UPDATE accessory_products SET status='selling',source_status='selling' WHERE id=99861");
      identityWithPermissions(99861L, "store.accessory-management." + scope + ".view");
      mvc.perform(get("/api/admin/store-accessory-products/99861")).andExpect(status().isForbidden());
      String action = List.of("warehouse", "selling").contains(tab) ? "edit" : "detail";
      identityWithPermissions(99861L, "store.accessory-management." + scope + ".view",
          "store.accessory-management." + scope + "." + action);
      mvc.perform(get("/api/admin/store-accessory-products/99861")).andExpect(status().isOk());
    }
    jdbc.update("UPDATE accessory_products SET source_status='warehouse',source_block_reason='OFF_SHELF' WHERE id=99861");
    identityWithPermissions(99862L, "store.accessory-management.recycle.view");
    assertThatThrownBy(() -> products.detail(99861L)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void purgeRequiresLocalRecycleStateAndPurgePermission() throws Exception {
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,status) VALUES (99851,1,'权限测试门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,total_stock,status,source_status,operations_deleted) VALUES (99851,'不可用商品',1,'selling','warehouse',FALSE),(99852,'正常商品',1,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO store_accessory_products (tenant_id,store_id,accessory_product_id,status,selected_by_account_id,edit_version) VALUES (1,99851,99851,'selling',1,UUID()),(1,99851,99852,'recycle',1,UUID())");

    identityWithPermissions(99851L, "store.accessory-management.operation-log.view");
    mvc.perform(delete("/api/admin/store-accessory-products/99851")).andExpect(status().isForbidden());
    identityWithPermissions(99851L, "store.accessory-management.warehouse.view");
    mvc.perform(delete("/api/admin/store-accessory-products/99851")).andExpect(status().isForbidden());
    identityWithPermissions(99851L, "store.accessory-management.selling.view");
    mvc.perform(delete("/api/admin/store-accessory-products/99851")).andExpect(status().isForbidden());
    identityWithPermissions(99851L,"store.accessory-management.recycle.purge");
    mvc.perform(delete("/api/admin/store-accessory-products/99851")).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_products WHERE accessory_product_id=99851",Long.class)).isOne();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=99851 AND operation_type='PURGE'",Long.class)).isZero();
    identityWithPermissions(99851L, "store.accessory-management.recycle.view");
    mvc.perform(delete("/api/admin/store-accessory-products/99852")).andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_products WHERE accessory_product_id=99852", Long.class)).isEqualTo(1);
  }

  @Test
  @Transactional
  void storeSelectionPricesAndUpstreamStateStayScopedToItsStore() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99801,'门店配件测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99801,1,'门店配件测试甲','cityPartner',99801,'enabled'),(99802,1,'门店配件测试乙','cityPartner',99801,'enabled')");
    jdbc.update("INSERT INTO roles (id,tenant_id,store_id,client_code,name,code,status) VALUES (99801,1,99801,'admin','店长','STORE_ACCESSORY_MANAGER','enabled'),(99802,1,99801,'admin','导购','STORE_ACCESSORY_GUIDE','enabled')");
    jdbc.update("INSERT INTO account_roles (account_id,role_id,client_code,tenant_id,store_id) VALUES (1,99801,'admin',1,99801),(1,99802,'admin',1,99801)");
    jdbc.update("INSERT INTO accessory_products (id,name,sku,total_stock,status,source_status,operations_deleted) VALUES (99801,'共享配件','store-accessory-test',3,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) VALUES (99811,99801,'规格 A',3,60)");
    jdbc.update("INSERT INTO accessory_product_prices (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES (99801,99811,'规格 A',99801,'门店配件测试级别',1,60,100,'manual')");
    jdbc.update("INSERT INTO accessory_product_guide_prices (accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price) VALUES (99801,99811,'规格 A',1,60,150)");

    identity(99801L);
    assertThat(products.pool()).extracting(StoreAccessoryProductService.PoolProduct::id).contains(99801L);
    long listingId = products.select(List.of(99801L)).getFirst().productId();
    assertThat(products.pool()).isEmpty();
    assertThat(products.detail(listingId).skus().getFirst().costPrice()).isEqualByComparingTo("100");
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(99801,99801,'accessory','测试分类')");
    priceRules.savePriceBatch("accessory", List.of(99801L), new BigDecimal("1.50"));
    products.saveEdit(listingId, 99801L, List.of(new StoreAccessoryProductService.SalePriceInput(99811L, null, "auto", null)));
    assertThat(products.detail(listingId).skus().getFirst().salePrice()).isEqualByComparingTo("150");
    jdbc.update("UPDATE accessory_product_prices SET price=200 WHERE accessory_product_id=99801");
    jdbc.update("UPDATE accessory_product_guide_prices SET price=170 WHERE accessory_product_id=99801");
    sqlSession.clearCache();
    var repriced = products.detail(listingId).skus().getFirst();
    assertThat(repriced.costPrice()).isEqualByComparingTo("200");
    assertThat(repriced.guidePrice()).isEqualByComparingTo("170");
    assertThat(repriced.salePrice()).isEqualByComparingTo("300");
    products.saveEdit(listingId, 99801L, List.of(new StoreAccessoryProductService.SalePriceInput(99811L, new BigDecimal("50"), "manual", new BigDecimal("0.25"))));
    assertThat(products.detail(listingId).skus().getFirst().salePrice()).isEqualByComparingTo("50");
    products.changeStatus(listingId, "selling", null, null);
    jdbc.update("UPDATE accessory_products SET source_status='warehouse',source_block_reason='OFF_SHELF' WHERE id=99801");
    sqlSession.clearCache();
    for (String remote : List.of("warehouse","recycle","purged")) {
      jdbc.update("UPDATE accessory_products SET source_status=? WHERE id=99801", remote);
      sqlSession.clearCache();
      var local = products.detail(listingId);
      assertThat(local.upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain",remote));
      assertThat(local.effectiveStatus()).isEqualTo("warehouse");
      assertThat(local.skus().getFirst().salePrice()).isEqualByComparingTo("50");
    }
    jdbc.update("UPDATE accessory_products SET operations_deleted=TRUE,operations_received=TRUE WHERE id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(listingId).upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","purged"));
    jdbc.update("UPDATE accessory_products SET operations_deleted=FALSE WHERE id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(listingId).status()).isEqualTo("selling");
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=99801");
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE accessory_product_id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(listingId).effectiveStatus()).isEqualTo("soldOut");
    assertThat(products.logs()).isNotEmpty();

    identity(99802L);
    assertThat(products.list()).isEmpty();
    assertThatThrownBy(() -> products.detail(listingId)).isInstanceOf(IllegalArgumentException.class);

    jdbc.update("UPDATE accessory_products SET source_status='selling',total_stock=3,source_block_reason=NULL WHERE id=99801");
    jdbc.update("UPDATE accessory_product_variants SET stock=3 WHERE id=99811");
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(99802,99802,'accessory','乙店分类')");
    sqlSession.clearCache();
    long second = products.select(List.of(99801L)).getFirst().productId();
    priceRules.savePriceBatch("accessory", List.of(99802L), new BigDecimal("1.50"));
    products.saveEdit(second, 99802L, List.of(new StoreAccessoryProductService.SalePriceInput(99811L, null, "auto", null)));
    products.changeStatus(second, "selling", null, null);
    products.changeStatus(second, "offShelf", "价格调整", null);
    jdbc.update("UPDATE accessory_products SET source_status='warehouse' WHERE id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(second).effectiveStatus()).isEqualTo("warehouse");
    identity(99801L);
    assertThat(products.detail(listingId).effectiveStatus()).isEqualTo("warehouse");
    jdbc.update("UPDATE accessory_products SET source_status='selling' WHERE id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(listingId).effectiveStatus()).isEqualTo("selling");
    jdbc.update("UPDATE accessory_product_variants SET stock=0,allow_oversell=TRUE WHERE id=99811");
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=99801");
    sqlSession.clearCache();
    assertThat(products.detail(listingId).effectiveStatus()).isEqualTo("selling");
    assertThat(products.detail(listingId).skus().getFirst().available()).isTrue();
    identity(99802L);
    assertThat(products.detail(second).effectiveStatus()).isEqualTo("warehouse");
    assertThat(products.detail(second).status()).isEqualTo("warehouse");
  }

  @Test
  void republishedProductKeepsItsExistingStoreListing() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99831,'重选测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99831,1,'重选测试门店','cityPartner',99831,'enabled')");
    jdbc.update("INSERT INTO roles (id,tenant_id,store_id,client_code,name,code,status) VALUES (99831,1,99831,'admin','重选测试角色','STORE_RESELECT_TEST','enabled')");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id) VALUES (99831,'重选测试供应商','platform',0)");
    jdbc.update("INSERT INTO product_categories (id,name,scope) VALUES (99831,'重选测试分类','accessory')");
    jdbc.update("INSERT INTO media_assets (id,public_id,storage_key,media_type,mime_type,owner_client_code) VALUES (99831,UUID(),'reselect-test','image','image/png','supply-chain')");
    jdbc.update("INSERT INTO accessory_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    jdbc.update("""
        INSERT INTO accessory_products
          (id,name,sku,supplier_id,category_id,detail,main_image_media_id,video_media_id,
           total_stock,status,source_status,operations_deleted)
        VALUES (99831,'重选测试商品','store-reselect-test',99831,99831,'详情',99831,99831,
          2,'selling','selling',FALSE)
        """);
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) VALUES (99841,99831,'规格 A',2,10)");
    jdbc.update("INSERT INTO accessory_product_prices (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES (99831,99841,'规格 A',99831,'重选测试级别',1.5,10,15,'manual')");
    SupplyCatalogFixture.ready(jdbc,"accessory",99831,99831,99831);
    for (long level : jdbc.queryForList("SELECT id FROM store_levels WHERE id<>99831",Long.class)) {
      SupplyCatalogFixture.ready(jdbc,"accessory",99831,99831,level);
    }
    jdbc.update("UPDATE stores SET store_level_id=99831 WHERE id=99831");

    identity(99831L);
    long historicalId = products.select(List.of(99831L)).getFirst().productId();
    var oldVersion = products.detail(historicalId).editVersion();
    jdbc.update("INSERT INTO store_accessory_sale_prices (store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES (99831,?,99841,12,'manual',1)", historicalId);
    jdbc.update("UPDATE accessory_products SET source_status='warehouse',source_block_reason='OFF_SHELF',status='recycle',operations_deleted=TRUE WHERE id=99831");
    jdbc.update("UPDATE store_accessory_products SET invalidated_at=NOW(),invalidated_reason='来源已失效' WHERE accessory_product_id=?", historicalId);

    upstreamIdentity("supply-chain");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY, 99831L, "selling");

    identity(99831L);
    assertThat(products.list()).extracting(StoreAccessoryProductService.ProductView::productId).containsExactly(historicalId);
    assertThat(products.pool()).isEmpty();
    assertThat(products.detail(historicalId).sourceUnavailable()).isFalse();
    assertThat(products.detail(historicalId).upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","selling"));
    assertThat(jdbc.queryForObject("SELECT sale_price FROM store_accessory_sale_prices WHERE product_id=?", BigDecimal.class, historicalId)).isEqualByComparingTo("12");
    assertThat(products.logs()).extracting(StoreAccessoryProductService.LogEntry::operationType)
        .contains("SELECT").doesNotContain("SOURCE_SHELF");
    jdbc.update("UPDATE accessory_products SET status='selling' WHERE id=99831");
    assertThat(products.pool()).isEmpty();
    assertThatThrownBy(() -> products.select(List.of(99831L))).hasMessageContaining("本店已存在");
    products.changeStatus(historicalId, "recycle", null, null);
    products.purge(historicalId);
    assertThat(products.pool()).extracting(StoreAccessoryProductService.PoolProduct::id).containsExactly(99831L);
    long freshId = products.select(List.of(99831L)).getFirst().productId();
    assertThat(freshId).isEqualTo(historicalId);
    assertThat(products.detail(freshId).editVersion()).isNotEqualTo(oldVersion);
    assertThatThrownBy(() -> products.changeStatus(freshId, "recycle", null, null, oldVersion))
        .hasMessage("该商品已重新选入，请刷新后再操作");
    assertThatThrownBy(() -> products.saveEdit(freshId, null, List.of(), null, List.of(), oldVersion))
        .hasMessage("该商品已重新选入，请刷新后再操作");
    assertThat(products.detail(freshId).status()).isEqualTo("warehouse");
    assertThat(products.detail(freshId).productId()).isEqualTo(99831L);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_sale_prices WHERE product_id=?", Long.class, freshId)).isZero();
  }

  @Test
  void upstreamEventsRemainIndependentAndScopedAfterBothUpstreamSidesDelete() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99821,'日志门店级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99821,1,'日志门店甲','cityPartner',99821,'enabled'),(99822,1,'日志门店乙','cityPartner',99821,'enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,sku,total_stock,status,source_status,operations_deleted) VALUES (99821,'日志配件','store-log-test',1,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO store_accessory_products (tenant_id,store_id,accessory_product_id,status,selected_by_account_id,edit_version) VALUES (1,99821,99821,'selling',1,UUID()),(1,99822,99821,'warehouse',1,UUID())");

    upstreamIdentity("supply-chain");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,99821L,"offShelf","其他",null);
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,99821L,"recycle");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,99821L,"purged");
    upstreamIdentity("admin");
    jdbc.update("UPDATE accessory_products SET status='recycle' WHERE id=99821");
    assertThatThrownBy(() -> lifecycle.purgeOperations(AccessoryLifecycleService.Kind.ACCESSORY,99821L)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    for (long id : List.of(99821L, 99822L)) {
      identity(id);
      assertThat(products.detail(99821L).upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","purged"));
      assertThat(products.logPage("","","","","",1,10).total()).isZero();
      assertThatThrownBy(() -> products.detail(99822L)).isInstanceOf(IllegalArgumentException.class);
      products.changeStatus(99821L,"recycle",null,null);
      products.purge(99821L);
      assertThat(products.list()).isEmpty();
      assertThat(products.logPage("","","","","",1,10).total()).isEqualTo(2);
    }
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=99821",String.class)).isEqualTo("purged");
  }

  @Test
  @Transactional
  void sourceRecoveryKeepsLiveFieldsAndPreventsDuplicateSelection() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99891,'失效测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99891,1,'失效甲店','cityPartner',99891,'enabled'),(99892,1,'失效乙店','cityPartner',99891,'enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,sku,total_stock,status,source_status,operations_deleted) VALUES (99891,'原商品','invalidation-test',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) VALUES (99891,99891,'原规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99891,99891,99891);
    identity(99891L);
    long first = products.select(List.of(99891L)).getFirst().productId();
    jdbc.update("UPDATE store_accessory_products SET status='selling' WHERE accessory_product_id=?", first);
    jdbc.update("INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id) VALUES(99891,99891,99891,30,'manual',1)");
    identity(99892L);
    long other = products.select(List.of(99891L)).getFirst().productId();
    var otherVersion = products.detail(other).editVersion();
    jdbc.update("UPDATE store_accessory_products SET invalidated_at=NOW(),invalidated_reason='旧遮罩' WHERE store_id=99891 AND accessory_product_id=?",first);
    jdbc.update("UPDATE accessory_products SET name='新商品',selection_generation=selection_generation+1 WHERE id=99891");
    jdbc.update("UPDATE accessory_product_variants SET variant_label='新规格',cost_price=99 WHERE id=99891");
    sqlSession.clearCache();
    identity(99891L);
    var current = products.detail(first);
    assertThat(current.name()).isEqualTo("新商品");
    assertThat(current.skus().getFirst().label()).isEqualTo("新规格");
    assertThat(current.effectiveStatus()).isEqualTo("selling");
    assertThat(current.sourceUnavailable()).isFalse();
    assertThatThrownBy(() -> products.select(List.of(99891L))).hasMessageContaining("本店已存在");
    assertThat(other).isEqualTo(first);
    assertThatThrownBy(() -> products.changeStatus(other, "recycle", null, null, otherVersion))
        .hasMessage("该商品已重新选入，请刷新后再操作");
    products.changeStatus(first,"recycle",null,null);
    products.purge(first);
    long fresh=products.select(List.of(99891L)).getFirst().productId();
    assertThat(fresh).isEqualTo(first);
    assertThat(products.detail(fresh).productId()).isEqualTo(99891L);
    identity(99892L);
    assertThat(products.detail(other).status()).isEqualTo("warehouse");
    assertThat(products.detail(other).name()).isEqualTo("新商品");
  }

  @Test
  @Transactional
  void sourceReasonsAdvanceWithinOneRoundWithoutReplacingSnapshotsOrAffectingOldRounds() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99893,'提示测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99893,1,'提示测试门店','cityPartner',99893,'enabled')");
    jdbc.update("INSERT INTO accessory_products (id,name,sku,total_stock,status,source_status,operations_deleted) VALUES (99893,'提示原商品','reason-test',2,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) VALUES (99893,99893,'原规格',2,10)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99893,99893,99893);
    identity(99893L);
    long listing = products.select(List.of(99893L)).getFirst().productId();
    upstreamIdentity("supply-chain");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY, 99893L, "offShelf", "其他", "测试");
    identity(99893L);
    assertThat(products.detail(listing).upstreamStates().getFirst().state()).isEqualTo("warehouse");
    upstreamIdentity("supply-chain");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,99893L,"recycle");
    lifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,99893L,"purged");
    identity(99893L);
    assertThat(products.detail(listing).upstreamStates()).containsExactly(new ProductUpstreamState("supply-chain","purged"));
    assertThat(products.logPage("","","","","",1,20).total()).isOne();
    assertThat(jdbc.queryForObject("SELECT invalidated_snapshot FROM store_accessory_products WHERE accessory_product_id=?",String.class,listing)).isNull();
  }

  @Test
  void logTimesPreserveDatabaseLocalDateTimeAcrossConnectionTimeZones() {
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99894,'时间测试级别',1)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type,store_level_id,status) VALUES (99894,1,'时间测试门店','cityPartner',99894,'enabled')");
    jdbc.update("""
        INSERT INTO store_accessory_operation_logs
          (id,tenant_id,store_id,accessory_product_id,product_name,operation_type,
           operation_summary,before_status,after_status,change_details,operator_name,operated_at)
        VALUES (99894,1,99894,99894,'时间测试商品','OFF_SHELF','下架商品',
          'selling','warehouse','{}','时间测试员工','2026-10-09 10:34:02')
        """);
    identity(99894L);
    var expected = java.time.LocalDateTime.of(2026, 10, 9, 10, 34, 2);
    var scopes = new CityPartnerStoreScope(new com.zdm.platform.security.CurrentIdentityProvider(org.mockito.Mockito.mock(com.zdm.platform.storeexit.StoreExitRecoveryState.class)), jdbc);
    for (String zone : List.of("Asia/Shanghai", "UTC")) {
      String url = MYSQL.getJdbcUrl();
      var datasource = new org.springframework.jdbc.datasource.DriverManagerDataSource(
          url + (url.contains("?") ? "&" : "?") + "connectionTimeZone=" + zone,
          MYSQL.getUsername(), MYSQL.getPassword());
      var reader = new StoreAccessoryLogReader(new JdbcTemplate(datasource), scopes, selectionSnapshots);
      assertThat(reader.logs()).singleElement().satisfies(log -> assertThat(log.operatedAt()).isEqualTo(expected));
      assertThat(reader.logPage("99894", "OFF_SHELF", "", "2026-10-09", "2026-10-09", 1, 10).records())
          .singleElement().satisfies(log -> assertThat(log.operatedAt()).isEqualTo(expected));
      assertThat(reader.logDetail(99894L).operatedAt()).isEqualTo(expected);
    }
  }

  private void priceRuleFixture() {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES "
        + "(99961,1,'新定价甲店','cityPartner','enabled'),(99962,1,'新定价乙店','cityPartner','enabled')");
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,parent_id,name) VALUES "
        + "(99960,99961,'accessory',NULL,'家具'),(99966,99961,'accessory',99960,'桌类'),"
        + "(99961,99961,'accessory',99966,'餐桌'),(99962,99961,'accessory',99966,'石材餐桌'),"
        + "(99963,99961,'accessory',99960,'奢石餐桌'),(99964,99962,'accessory',NULL,'他店分类'),"
        + "(99965,99961,'finished',NULL,'配件')");
    jdbc.update("INSERT INTO roles(id,name,code,client_code,tenant_id,store_id,status) VALUES "
        + "(99961,'店长','rule-manager','admin',1,99961,'enabled'),"
        + "(99962,'导购','rule-sales','admin',1,99961,'enabled'),"
        + "(99963,'他店角色','rule-other','admin',1,99962,'enabled')");
    identity(99961L);
  }

  @Test
  @Transactional
  void priceBatchesOnlySetExplicitCategories() {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99961L), new BigDecimal("2.50"));
    assertThat(priceRules.list("price", "accessory")).singleElement()
        .satisfies(rule -> assertThat(rule.categoryId()).isEqualTo(99961L));
    assertThat(priceRules.categories("accessory")).hasSize(5);
    priceRules.savePriceBatch("accessory", List.of(99962L), new BigDecimal("3.00"));
    assertThat(priceRules.list("price", "accessory")).hasSize(2)
        .noneMatch(rule -> rule.categoryId().equals(99963L));
    priceRules.savePriceBatch("accessory", List.of(99961L, 99962L), new BigDecimal("2.20"));
    assertThat(priceRules.list("price", "accessory")).hasSize(2)
        .allSatisfy(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("2.20"));
  }

  @Test
  @Transactional
  void batchWritesIsolateTypesStoresAndRolesAndRejectInvalidTargetsWithoutPartialWrites() {
    priceRuleFixture();
    priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.90"));
    priceRules.createDiscount("accessory", 99962L, new BigDecimal("0.10"));
    priceRules.createDiscount("finished", 99961L, new BigDecimal("1.00"));
    assertThat(priceRules.list("discount", "finished")).singleElement()
        .satisfies(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("1.00"));
    assertThat(priceRules.list("discount", "accessory")).hasSize(2);
    assertThatThrownBy(() -> priceRules.savePriceBatch("accessory", List.of(99961L, 99965L), BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(priceRules.list("price", "accessory")).isEmpty();
    assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99963L, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class)
        .hasMessage("请选择本门店当前类型的已启用分类或角色");
    assertThatThrownBy(() -> priceRules.savePriceBatch("accessory", List.of(99964L), BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> priceRules.savePriceBatch("accessory", List.of(99961L), new BigDecimal("1.234")))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> priceRules.savePriceBatch("accessory", List.of(99961L, 99961L), BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    identity(99962L);
    assertThat(priceRules.list("discount", "accessory")).isEmpty();
    assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99961L, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void priceBatchRemainsAvailableButDiscountBatchEndpointIsRemoved() throws Exception {
    priceRuleFixture();
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.view");
    mvc.perform(get("/api/admin/store-price-rules/price/categories?scope=accessory"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].effectiveCoefficient").doesNotExist())
        .andExpect(jsonPath("$.data[0].sourceName").doesNotExist());
    mvc.perform(get("/api/admin/store-price-rules/price?scope=finished")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/store-price-rules/discount/roles?scope=accessory")).andExpect(status().isForbidden());
    String payload = "{\"targetIds\":[99961,99962],\"coefficient\":2.2}";
    String endpoint = "/api/admin/store-price-rules/price/batch?scope=accessory";
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content(payload)).andExpect(status().isForbidden());
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.batch-set");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content(payload)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].status").doesNotExist());
    identityWithPermissions(99961L, "store.price-configuration.discount.finished.batch-set");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
        "/api/admin/store-price-rules/discount/batch?scope=finished")
        .contentType("application/json").content("{\"targetIds\":[99961],\"coefficient\":0.8}"))
        .andExpect(result -> assertThat(result.getHandler()).isNull())
        .andExpect(result -> assertThat(result.getResolvedException())
            .isInstanceOf(org.springframework.web.HttpRequestMethodNotSupportedException.class));
    assertThat(priceRules.list("discount", "finished")).isEmpty();
  }

  @Test
  @Transactional
  void removedPriceMaintenancePermissionsCannotWriteAndDiscountActionsAreExplicit() throws Exception {
    priceRuleFixture();
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.create",
        "store.price-configuration.price.accessory.edit", "store.price-configuration.price.accessory.delete",
        "store.price-configuration.price.accessory.toggle-status");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
        "/api/admin/store-price-rules/price/batch?scope=accessory")
        .contentType("application/json").content("{\"targetIds\":[99961],\"coefficient\":2}"))
        .andExpect(status().isForbidden());
    var routeNames = java.util.Arrays.stream(StorePriceRuleController.class.getDeclaredMethods())
        .filter(method -> method.isAnnotationPresent(org.springframework.web.bind.annotation.GetMapping.class)
            || method.isAnnotationPresent(org.springframework.web.bind.annotation.PostMapping.class)
            || method.isAnnotationPresent(org.springframework.web.bind.annotation.PutMapping.class)
            || method.isAnnotationPresent(org.springframework.web.bind.annotation.DeleteMapping.class))
        .map(java.lang.reflect.Method::getName).toList();
    assertThat(routeNames).containsExactlyInAnyOrder("list", "categories", "roles", "batch", "clearPriceBatch", "savePrices",
        "createDiscount", "editDiscount", "discountStatus", "deleteDiscount");
  }

  @Test
  @Transactional
  void clearingPriceCoefficientsIsScopedAtomicAndDoesNotChangeDiscountRules() throws Exception {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99961L, 99962L), BigDecimal.ONE);
    priceRules.savePriceBatch("finished", List.of(99965L), BigDecimal.ONE);
    priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.80"));
    assertThatThrownBy(() -> priceRules.clearPriceBatch("accessory", List.of(99961L, 99964L)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> priceRules.clearPriceBatch("accessory", List.of(99961L, 99965L)))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(priceRules.list("price", "accessory")).hasSize(2);
    String endpoint = "/api/admin/store-price-rules/price/batch-clear?scope=accessory";
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.view");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content("{\"targetIds\":[99961]}"))
        .andExpect(status().isForbidden());
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.batch-set");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content("{\"targetIds\":[99961]}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
        .andExpect(jsonPath("$.data[0].categoryId").value(99962));
    assertThat(priceRules.list("price", "accessory")).singleElement();
    assertThat(priceRules.list("price", "finished")).singleElement();
    assertThat(priceRules.list("discount", "accessory")).singleElement();
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content("{\"targetIds\":[99961]}"))
        .andExpect(status().isOk());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content("{\"targetIds\":[]}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @Transactional
  void mixedCategorySaveValidatesEveryChangeBeforeWritingAndRequiresScopedPermission() throws Exception {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99961L), BigDecimal.ONE);
    var clear = new StorePriceRuleService.PriceChange(99961L, null);
    assertThatThrownBy(() -> priceRules.savePrices("accessory", List.of(clear,
        new StorePriceRuleService.PriceChange(99962L, new BigDecimal("1.234")))))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> priceRules.savePrices("accessory", List.of(clear,
        new StorePriceRuleService.PriceChange(99964L, BigDecimal.ONE))))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(priceRules.list("price", "accessory")).singleElement();
    String endpoint = "/api/admin/store-price-rules/price/save?scope=accessory";
    String payload = "{\"changes\":[{\"categoryId\":99961,\"coefficient\":null},"
        + "{\"categoryId\":99962,\"coefficient\":2.50},{\"categoryId\":99963,\"coefficient\":3.00}]}";
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.view");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content(payload)).andExpect(status().isForbidden());
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.batch-set");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content(payload)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.length()").value(2));
    assertThat(priceRules.list("price", "accessory")).noneMatch(rule -> rule.categoryId().equals(99961L))
        .anySatisfy(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("2.50"))
        .anySatisfy(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("3.00"));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(endpoint)
        .contentType("application/json").content("{\"changes\":[null]}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  @Transactional
  void priceWritesRejectNonLeafCategoriesAtEveryEndpointWithoutPartialChanges() throws Exception {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99961L), BigDecimal.ONE);
    storeCategories.updateStatus(99961L, "accessory", "disabled");
    assertThatThrownBy(() -> priceRules.savePriceBatch("accessory", List.of(99966L), BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    storeCategories.updateStatus(99962L, "accessory", "disabled");
    priceRules.savePriceBatch("accessory", List.of(99966L), BigDecimal.ONE);
    assertThat(storeCategories.hasPriceCoefficient(99966L, "accessory")).isTrue();
    storeCategories.updateStatus(99961L, "accessory", "enabled");
    assertThat(storeCategories.hasPriceCoefficient(99966L, "accessory")).isFalse();
    storeCategories.updateStatus(99962L, "accessory", "enabled");
    identityWithPermissions(99961L, "store.price-configuration.price.accessory.batch-set");
    for (String path : List.of("batch", "batch-clear")) {
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
          "/api/admin/store-price-rules/price/" + path + "?scope=accessory")
          .contentType("application/json").content("{\"targetIds\":[99961,99960],\"coefficient\":2.0}"))
          .andExpect(status().isBadRequest());
    }
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
        "/api/admin/store-price-rules/price/save?scope=accessory")
        .contentType("application/json").content("{\"changes\":[{\"categoryId\":99961,\"coefficient\":null},"
            + "{\"categoryId\":99966,\"coefficient\":2.0}]}"))
        .andExpect(status().isBadRequest());
    assertThat(priceRules.list("price", "accessory")).singleElement()
        .satisfies(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("1.00"));
    priceRules.savePriceBatch("accessory", List.of(99963L), new BigDecimal("2.00"));
    priceRules.savePriceBatch("finished", List.of(99965L), new BigDecimal("3.00"));
    assertThat(priceRules.list("price", "finished")).singleElement();
  }

  @Test
  @Transactional
  void addingChildrenRequiresConfirmationAndClearsOnlyParentPriceWithoutRestoration() {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99963L), new BigDecimal("1.50"));
    priceRules.savePriceBatch("finished", List.of(99965L), new BigDecimal("2.00"));
    priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.80"));
    assertThat(storeCategories.hasPriceCoefficient(99963L, "accessory")).isTrue();
    assertThatThrownBy(() -> storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", 99963L, "新三级", "enabled"))).isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("请确认");
    assertThat(storeCategories.listOrdered("accessory")).noneMatch(item -> "新三级".equals(item.getName()));
    assertThat(priceRules.list("price", "accessory")).hasSize(1);
    var child = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", 99963L, "新三级", "enabled", true));
    assertThat(priceRules.list("price", "accessory")).isEmpty();
    assertThat(priceRules.list("price", "finished")).hasSize(1);
    assertThat(priceRules.list("discount", "accessory")).hasSize(1);
    assertThat(storeCategories.hasPriceCoefficient(child.getId(), "accessory")).isFalse();
    var sibling = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", 99963L, "另一个三级", "enabled"));
    storeCategories.deleteCategory(child.getId(), "accessory");
    storeCategories.deleteCategory(sibling.getId(), "accessory");
    assertThat(storeCategories.hasPriceCoefficient(99963L, "accessory")).isFalse();
    priceRules.savePriceBatch("accessory", List.of(99963L), BigDecimal.ONE);
    storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "finished", 99965L, "新配件下级", "disabled", true));
    assertThat(priceRules.list("price", "finished")).hasSize(1);
    assertThat(priceRules.list("price", "accessory")).hasSize(1);
  }

  @Test
  @Transactional
  void childCreationCheckRequiresCategoryPermissionAndScopeAndFailedCreationPreservesPrice() throws Exception {
    priceRuleFixture();
    priceRules.savePriceBatch("accessory", List.of(99961L), BigDecimal.ONE);
    identityWithPermissions(99961L, "admin.tenant.store-category-management.accessory.create-child");
    mvc.perform(get("/api/admin/store-categories/99961/child-creation-check?scope=accessory"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(true));
    mvc.perform(get("/api/admin/store-categories/99964/child-creation-check?scope=accessory"))
        .andExpect(status().isBadRequest());
    mvc.perform(get("/api/admin/store-categories/99965/child-creation-check?scope=finished"))
        .andExpect(status().isForbidden());
    assertThatThrownBy(() -> storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", 99961L, "第四级", "enabled", true))).isInstanceOf(IllegalArgumentException.class);
    assertThat(priceRules.list("price", "accessory")).hasSize(1);
    identityWithPermissions(99961L, "admin.tenant.store-category-management.accessory.view");
    mvc.perform(get("/api/admin/store-categories/99961/child-creation-check?scope=accessory"))
        .andExpect(status().isForbidden());
  }

  @Test
  @Transactional
  void explicitDiscountCreationRejectsDuplicatesInvalidRolesAndCoefficientsWithoutOverwriting() {
    priceRuleFixture();
    priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.80"));
    assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.70")))
        .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("请勿重复新增");
    assertThat(priceRules.list("discount", "accessory")).singleElement()
        .satisfies(rule -> assertThat(rule.coefficient()).isEqualByComparingTo("0.80"));
    priceRules.createDiscount("finished", 99961L, new BigDecimal("1.00"));
    assertThat(priceRules.list("discount", "finished")).singleElement();
    assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99963L, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    jdbc.update("UPDATE roles SET status = 'disabled' WHERE id = 99962");
    assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99962L, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    jdbc.update("UPDATE roles SET status = 'enabled' WHERE id = 99962");
    for (BigDecimal invalid : List.of(BigDecimal.ZERO, new BigDecimal("1.01"), new BigDecimal("1000"), new BigDecimal("0.123"))) {
      assertThatThrownBy(() -> priceRules.createDiscount("accessory", 99962L, invalid))
          .isInstanceOf(IllegalArgumentException.class);
    }
    assertThat(priceRules.list("discount", "accessory")).hasSize(1);
  }

  @Test
  @Transactional
  void discountCreateEndpointRequiresItsOwnScopedPermissionAndRequiredFields() throws Exception {
    priceRuleFixture();
    String path = "/api/admin/store-price-rules/discount?scope=accessory";
    var post = org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path);
    identityWithPermissions(99961L, "store.price-configuration.discount.accessory.batch-set");
    mvc.perform(post.contentType("application/json").content("{\"roleId\":99961,\"coefficient\":0.8}"))
        .andExpect(status().isForbidden());
    identityWithPermissions(99961L, "store.price-configuration.discount.accessory.create");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path)
        .contentType("application/json").content("{\"roleId\":99961}"))
        .andExpect(status().isBadRequest());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path)
        .contentType("application/json").content("{\"roleId\":99961,\"coefficient\":0.8}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(
        "/api/admin/store-price-rules/discount?scope=finished")
        .contentType("application/json").content("{\"roleId\":99961,\"coefficient\":0.8}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @Transactional
  void discountMaintenancePreservesCreationAuditAndIsolatesStoreScopeAndPriceRules() {
    priceRuleFixture();
    priceRules.createDiscount("accessory", 99961L, new BigDecimal("0.80"));
    priceRules.createDiscount("accessory", 99962L, new BigDecimal("0.90"));
    priceRules.savePriceBatch("accessory", List.of(99963L), BigDecimal.ONE);
    var discountId = priceRules.list("discount", "accessory").getFirst().id();
    assertThatThrownBy(() -> priceRules.updateDiscount(discountId, "accessory", 99961L, new BigDecimal("1.01")))
        .isInstanceOf(IllegalArgumentException.class);
    var initial = priceRules.list("discount", "accessory").stream()
        .filter(rule -> rule.roleId().equals(99961L)).findFirst().orElseThrow();
    assertThat(initial.status()).isEqualTo("enabled");
    priceRules.updateDiscount(initial.id(), "accessory", 99961L, new BigDecimal("0.75"));
    var edited = priceRules.list("discount", "accessory").stream()
        .filter(rule -> rule.id().equals(initial.id())).findFirst().orElseThrow();
    assertThat(edited.coefficient()).isEqualByComparingTo("0.75");
    assertThat(edited.createdAt()).isEqualTo(initial.createdAt());
    assertThat(edited.createdByName()).isEqualTo(initial.createdByName());
    assertThatThrownBy(() -> priceRules.updateDiscount(initial.id(), "accessory", 99962L, BigDecimal.ONE))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> priceRules.updateDiscountStatus(initial.id(), "finished", "disabled"))
        .isInstanceOf(IllegalArgumentException.class);
    priceRules.updateDiscountStatus(initial.id(), "accessory", "disabled");
    priceRules.updateDiscount(initial.id(), "accessory", 99961L, new BigDecimal("0.70"));
    assertThat(priceRules.list("discount", "accessory")).anySatisfy(rule -> {
      assertThat(rule.id()).isEqualTo(initial.id());
      assertThat(rule.status()).isEqualTo("disabled");
    });
    priceRules.updateDiscountStatus(initial.id(), "accessory", "enabled");
    identity(99962L);
    assertThatThrownBy(() -> priceRules.deleteDiscount(initial.id(), "accessory"))
        .isInstanceOf(IllegalArgumentException.class);
    identity(99961L);
    priceRules.deleteDiscount(initial.id(), "accessory");
    assertThat(priceRules.list("discount", "accessory")).hasSize(1);
    assertThat(priceRules.list("price", "accessory")).hasSize(1);
    priceRules.createDiscount("accessory", 99961L, BigDecimal.ONE);
  }

  @Test
  @Transactional
  void discountMaintenanceEndpointsRequireIndependentPermissions() throws Exception {
    priceRuleFixture();
    priceRules.createDiscount("accessory", 99961L, BigDecimal.ONE);
    Long id = priceRules.list("discount", "accessory").getFirst().id();
    identityWithPermissions(99961L, "store.price-configuration.discount.accessory.view");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
        "/api/admin/store-price-rules/discount/" + id + "?scope=accessory")
        .contentType("application/json").content("{\"roleId\":99961,\"coefficient\":0.8}"))
        .andExpect(status().isForbidden());
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
        "/api/admin/store-price-rules/discount/" + id + "/status?scope=accessory")
        .contentType("application/json").content("{\"status\":\"disabled\"}"))
        .andExpect(status().isForbidden());
    mvc.perform(delete("/api/admin/store-price-rules/discount/" + id + "?scope=accessory"))
        .andExpect(status().isForbidden());
    identityWithPermissions(99961L, "store.price-configuration.discount.accessory.toggle-status");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(
        "/api/admin/store-price-rules/discount/" + id + "/status?scope=accessory")
        .contentType("application/json").content("{\"status\":\"disabled\"}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data[0].status").value("disabled"));
    identityWithPermissions(99961L, "store.price-configuration.discount.accessory.delete");
    mvc.perform(delete("/api/admin/store-price-rules/discount/" + id + "?scope=accessory"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
  }

  @Test
  @Transactional
  void archivingSkuClearsItsStoreSalePricesButPreservesOtherSkusAndLogs() {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, saleInputs("auto"));
    identity(99602L);
    Long otherListing = products.select(List.of(99601L)).getFirst().productId();
    jdbc.update("INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id,sale_coefficient) VALUES(99602,?,99601,120,'manual',1,1.2)", otherListing);
    String historicalLog = jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1", String.class, listing);
    upstreamIdentity("supply-chain");
    AccessoryProductService target = org.springframework.test.util.AopTestUtils.getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    var before = supplyEditAudit.prepare(product, accessoryLogs.snapshot(product, false));
    specChanges.sourceSaved(KIND, 99601L, java.util.Set.of(), java.util.Set.of(99601L), true, true, false, before.before(), before.stores());
    assertThat(jdbc.queryForObject("SELECT spec_deleted FROM accessory_product_variants WHERE id=99601", Boolean.class)).isTrue();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_sale_prices WHERE sku_id=99601", Integer.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT sale_price FROM store_accessory_sale_prices WHERE product_id=? AND sku_id=99602", BigDecimal.class, listing)).isEqualByComparingTo("300");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_prices WHERE sku_id=99601", Integer.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1", String.class, listing)).isEqualTo(historicalLog);
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"warehouse", "selling", "recycle"})
  @Transactional
  void supplyEditSynchronizesFullHistoryAcrossClientsWithoutLeakingStoreCosts(String listingStatus) throws Exception {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, saleInputs("auto"));
    jdbc.update("UPDATE store_accessory_products SET status=? WHERE accessory_product_id=?", listingStatus, listing);
    upstreamIdentity("supply-chain");
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    var context = supplyEditAudit.prepare(product, accessoryLogs.snapshot(product, false));
    jdbc.update("DELETE FROM store_accessory_sale_prices WHERE sku_id=99601");
    jdbc.update("DELETE FROM accessory_product_variants WHERE id=99601");
    jdbc.update("UPDATE accessory_products SET name='修改后的商品' WHERE id=99601");
    jdbc.update("UPDATE accessory_product_prices SET price=400 WHERE sku_id=99602");
    sqlSession.clearCache();
    product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    supplyEditAudit.record(product, context, accessoryLogs.snapshot(product, false));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='SOURCE_UPDATE'",Long.class,listing)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=99601 AND business_client_code='admin' AND operation_type='SOURCE_UPDATE'",Long.class)).isZero();
    String audit=jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=99601 AND business_client_code='supply-chain' AND operation_type='UPDATE'",String.class);
    var details=new com.fasterxml.jackson.databind.ObjectMapper().readTree(audit);
    assertThat(details.path("销售规格").path("before").size()).isEqualTo(2);
    assertThat(details.path("销售规格").path("after").size()).isOne();
    identity(99601L);
    var local=products.detail(listing);
    assertThat(local.status()).isEqualTo(listingStatus);
    assertThat(local.name()).isEqualTo("修改后的商品");
    assertThat(local.skus().getFirst().salePrice()).isEqualByComparingTo("600");
  }

  @Test
  @Transactional
  void supplyInformationOnlyEditUsesClientSummariesAndFilteredStoreLog() throws Exception {
    Long listing = salePriceFixture();
    upstreamIdentity("supply-chain");
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    var before = accessoryLogs.snapshot(product, false);
    var context = supplyEditAudit.prepare(product, before);
    product.setName("仅修改名称");
    var after = new java.util.LinkedHashMap<>(before);
    after.put("商品名称", product.getName());
    supplyEditAudit.record(product, context, after);
    assertThat(jdbc.queryForObject("SELECT operation_summary FROM accessory_operation_logs WHERE product_id=99601 AND business_client_code='supply-chain' AND operation_type='UPDATE'", String.class)).isEqualTo("该商品信息已被修改");
    identity(99601L);
    var page = products.logPage(null, "SOURCE_UPDATE", null, null, null, 1, 20);
    assertThat(page.total()).isZero();
    for (String type : List.of("SELECT", "SOURCE_UPDATE", "OPERATIONS_OFF_SHELF")) {
      jdbc.update("""
          INSERT INTO store_accessory_operation_logs
            (tenant_id,store_id,accessory_product_id,product_name,operation_type,operation_summary,operator_name,change_details)
          SELECT tenant_id,store_id,accessory_product_id,'门店历史日志',?,'旧操作文案','测试人员','{}'
          FROM store_accessory_products WHERE accessory_product_id=?
          """, type, listing);
    }
    var current = products.logPage("门店历史日志", null, null, null, null, 1, 1);
    assertThat(current.total()).isOne();
    var selection = current.records().getFirst();
    assertThat(selection.operationType()).isEqualTo("SELECT");
    assertThat(selection.operationSummary()).isEqualTo("从选品中心挑选放入本店仓库");
    assertThat(products.logDetail(selection.id()).operationSummary()).isEqualTo(selection.operationSummary());
    assertThat(jdbc.queryForObject("SELECT operation_summary FROM store_accessory_operation_logs WHERE id=?",
        String.class, selection.id())).isEqualTo("旧操作文案");
    assertThat(products.logs().stream().filter(log -> "门店历史日志".equals(log.productName())))
        .extracting(log -> log.operationType()).containsExactly("SELECT");
    var retired = jdbc.queryForList("""
        SELECT id FROM store_accessory_operation_logs
        WHERE accessory_product_id=? AND operation_type IN ('SOURCE_UPDATE','OPERATIONS_OFF_SHELF')
        """, Long.class, listing);
    assertThat(retired).hasSize(2);
    for (Long id : retired) {
      assertThatThrownBy(() -> products.logDetail(id)).isInstanceOf(IllegalArgumentException.class)
          .hasMessage("本门店操作日志不存在");
    }
    assertThat(products.logPage("门店历史日志", "OPERATIONS_OFF_SHELF", null, null, null, 1, 20).records())
        .isEmpty();
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"warehouse", "selling", "recycle"})
  @Transactional
  void supplyNewSkuWaitsForOperationsAndPreservesStoreStatus(String status) throws Exception {
    Long listing = salePriceFixture();
    products.saveEdit(listing,99601L,saleInputs("manual"));
    jdbc.update("UPDATE store_accessory_products SET status=? WHERE accessory_product_id=?",status,listing);
    var event = addSupplySku();
    supplyEditAudit.record(event.product(),event.context(),event.after());
    identity(99601L);
    var before = products.detail(listing);
    assertThat(before.status()).isEqualTo(status);
    assertThat(before.skus()).extracting(v -> v.skuId()).containsExactly(99601L,99602L);
    assertThat(before.specChanges()).isEmpty();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type IN ('OFF_SHELF','SOURCE_UPDATE')",Integer.class,listing)).isZero();
    specChanges.finishOperations(KIND,99601,List.of(99603L),List.of());
    if ("recycle".equals(status)) {
      assertThat(products.detail(listing).specChanges()).isEmpty();
      products.changeStatus(listing,"warehouse",null,null);
    }
    var opened = products.detail(listing);
    assertThat(opened.skus()).hasSize(3);
    assertThat(opened.skus().getLast().salePrice()).isNull();
    assertThat(opened.specChanges()).extracting(CatalogSpecChanges.Task::skuId).containsExactly(99603L);
    assertThatThrownBy(() -> products.saveEdit(listing,99601L,saleInputs("manual"),before.specRevision(),List.of()))
        .hasMessage(CatalogSpecChanges.STALE);
    var priced = products.saveEdit(listing,99601L,List.of(new StoreAccessoryProductService.SalePriceInput(
        99603L,new BigDecimal("450"),"manual",new BigDecimal("1.5"))),opened.specRevision(),List.of());
    assertThat(priced.specChanges()).isEmpty();
    assertThat(priced.skus().getLast().salePrice()).isEqualByComparingTo("450");
    assertThat(priced.status()).isEqualTo("recycle".equals(status) ? "warehouse" : status);
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
  @Transactional
  void confirmsSuggestedPriceWithAnOperationsLogThenActivatesStoreFollowingPrice(boolean reactivated) throws Exception {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, saleInputs("manual"));
    if (reactivated) {
      String operationsArchive = """
          {"variant":{"skuId":99603,"variantLabel":"新增规格","stock":8,"costPrice":22,"displayMode":"single"},
           "guide":{"skuId":99603,"price":44},"tiers":[{"skuId":99603,"storeLevelId":99601,"price":220}]}
          """;
      String storeArchive = """
          {"variant":{"skuId":99603,"variantLabel":"新增规格","stock":8,"displayMode":"single","salePrice":110},
           "guide":{"skuId":99603,"price":44},"tiers":[{"skuId":99603,"storeLevelId":99601,"price":220}]}
          """;
      jdbc.update("""
          INSERT INTO catalog_spec_tasks(product_kind,product_id,store_id,sku_id,task_state,snapshot,handled)
          VALUES('accessory',99601,0,99603,'removed',?,TRUE)
          """, operationsArchive);
      jdbc.update("""
          INSERT INTO catalog_spec_tasks(product_kind,product_id,tenant_id,store_id,sku_id,task_state,snapshot,handled)
          SELECT 'accessory',99601,tenant_id,store_id,99603,'removed',?,TRUE FROM store_accessory_products WHERE accessory_product_id=?
          """, storeArchive, listing);
    }
    addSupplySku();
    jdbc.update("UPDATE accessory_product_variants SET stock=1 WHERE id=99603");
    jdbc.update("UPDATE accessory_products SET total_stock=4 WHERE id=99601");
    jdbc.update("UPDATE accessory_product_prices SET price_coefficient=10 WHERE sku_id=99603");
    pricingLevels.listOperationalPricingLevels().stream().filter(level -> !level.id().equals(99601L)).forEach(level ->
        jdbc.update("""
            INSERT INTO accessory_product_prices
              (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)
            VALUES(99601,99603,'新增规格',?,?,10,30,300,'manual')
            """, level.id(), level.name()));
    jdbc.update("""
        INSERT INTO accessory_product_guide_prices(accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price,price_source)
        VALUES(99601,99603,'新增规格',2,30,60,'manual')
        """);
    sqlSession.clearCache();

    upstreamIdentity("supply-chain");
    var service = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(
        service, "attachDetails", accessoryProducts.getById(99601L));
    var request = new AccessoryProduct();
    request.setExpectedSpecRevision(product.getSpecRevision());
    request.setGuidePrices(product.getGuidePrices().stream().filter(row -> row.getSkuId().equals(99603L)).toList());
    request.setMarkupPrices(product.getMarkupPrices().stream().filter(row -> row.getSkuId().equals(99603L)).toList());
    accessoryProducts.updateOperationWithDetails(99601L, request, true);
    assertThat(specChanges.tasks(KIND, 99601, 0)).isEmpty();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=99601 AND business_client_code='admin' AND operation_type='UPDATE'",Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT price FROM accessory_product_guide_prices WHERE sku_id=99603",BigDecimal.class)).isEqualByComparingTo("60");
    identity(99601L);
    var pending = products.detail(listing);
    assertThat(pending.skus().getLast().salePrice()).isNull();
    var updated = products.saveEdit(listing, 99601L, List.of(new StoreAccessoryProductService.SalePriceInput(
        99603L, BigDecimal.ONE, "auto", BigDecimal.ONE)), pending.specRevision(), List.of());
    assertThat(updated.specChanges()).isEmpty();
    assertThat(updated.skus().getLast().priceMode()).isEqualTo("auto");
    assertThat(updated.skus().getLast().saleCoefficient()).isEqualByComparingTo("1.50");
    assertThat(updated.skus().getLast().salePrice()).isEqualByComparingTo("450.00");
    var expectedBeforeSkus = reactivated ? List.of(99601L, 99602L, 99603L) : List.of(99601L, 99602L);
    var storeLog = new com.fasterxml.jackson.databind.ObjectMapper().readTree(jdbc.queryForObject("""
        SELECT change_details FROM store_accessory_operation_logs
        WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1
        """, String.class, listing));
    assertThat(storeLog.at("/总库存/before").asLong()).isEqualTo(3);
    assertThat(storeLog.at("/总库存/after").asLong()).isEqualTo(4);
    assertThat(storeLog.at("/销售规格/before")).extracting(row -> row.path("skuId").asLong())
        .containsExactlyElementsOf(expectedBeforeSkus);
    assertThat(storeLog.at("/销售规格/after")).extracting(row -> row.path("skuId").asLong())
        .containsExactly(99601L, 99602L, 99603L);
    if (reactivated) {
      var archived = storeLog.at("/销售规格/before/2");
      assertThat(archived.path("specRemoval").asText()).isEqualTo("handled");
      assertThat(archived.path("salePrice").asInt()).isEqualTo(110);
      assertThat(archived.has("costPrice")).isFalse();
    }
    assertThat(storeLog.at("/销售规格/after/2/salePrice").asInt()).isEqualTo(450);
  }

  record SupplySkuEvent(AccessoryProduct product, AccessorySupplyEditAuditService.EditContext context, java.util.Map<String,Object> after) {}
  private SupplySkuEvent addSupplySku() {
    upstreamIdentity("supply-chain");
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    var context = supplyEditAudit.prepare(product, accessoryLogs.snapshot(product, false));
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99603,99601,'新增规格',0,30)");
    jdbc.update("INSERT INTO accessory_product_prices(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(99601,99603,'新增规格',99601,'售价级别',1,30,300,'manual')");
    sqlSession.clearCache();
    product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    specChanges.sourceSaved(KIND,99601,java.util.Set.of(99603L),java.util.Set.of(),true,true,false,context.before(),context.stores());
    return new SupplySkuEvent(product, context, accessoryLogs.snapshot(product, false));
  }

  @Test
  @Transactional
  void sourceHistoryKeepsTheOriginalFirstGroupWhenItsNameIsReused() throws Exception {
    salePriceFixture();
    jdbc.update("""
        UPDATE accessory_product_variants SET display_mode='layered',created_at='2026-01-01 10:00:00',
          sales_attributes=JSON_OBJECT('color',IF(id=99601,'选项2','选项1'),'size','10061')
        WHERE accessory_product_id=99601
        """);
    jdbc.update("""
        INSERT INTO accessory_product_variants
          (id,accessory_product_id,variant_label,display_mode,sales_attributes,stock,sku_order,created_at)
        VALUES (99603,99601,'选项2 / 10062','layered','{"color":"选项2","size":"10062"}',1,3,'2026-01-01 10:00:00')
        """);
    var json = new com.fasterxml.jackson.databind.ObjectMapper();
    var before = json.readTree("""
        {"规格维度":[{"key":"color","name":"颜色","values":["选项1","选项2"]},
                    {"key":"size","name":"尺寸","values":["10061","10062"]}],
         "销售规格":[{"skuId":99601,"salesAttributes":{"color":"选项2","size":"10061"}},
                    {"skuId":99602,"salesAttributes":{"color":"选项1","size":"10061"}},
                    {"skuId":99603,"salesAttributes":{"color":"选项2","size":"10062"}}]}
        """);
    specChanges.sourceSaved(KIND, 99601L, java.util.Set.of(), java.util.Set.of(99601L, 99603L),
        true, true, false, before, List.of());
    assertThat(jdbc.queryForObject("""
        SELECT JSON_UNQUOTE(JSON_EXTRACT(deleted_snapshot,'$.firstGroupSkuIds'))
        FROM accessory_product_variants WHERE id=99601
        """, String.class)).isEqualTo("[99603]");

    jdbc.update("UPDATE accessory_product_variants SET updated_at='2026-01-02 11:00:00' WHERE id IN (99601,99603)");
    jdbc.update("""
        UPDATE accessory_product_variants SET deleted_snapshot=JSON_REMOVE(deleted_snapshot,'$.firstGroupSkuIds'),
          updated_at='2026-01-02 11:00:00' WHERE id=99601
        """);
    jdbc.update("""
        INSERT INTO accessory_product_variants
          (id,accessory_product_id,variant_label,display_mode,sales_attributes,stock,sku_order,created_at)
        VALUES (99604,99601,'选项2 / 10061','layered','{"color":"选项2","size":"10061"}',1,4,'2026-01-03 10:00:00')
        """);
    var history = specChanges.sourceHistory(KIND, 99601L).stream()
        .collect(java.util.stream.Collectors.toMap(CatalogSpecChanges.Task::skuId, CatalogSpecChanges.Task::snapshot));
    assertThat(history.get(99601L).path("peerSkuIds").toString()).isEqualTo("[99602]");
    assertThat(history.get(99601L).path("firstGroupSkuIds").toString()).isEqualTo("[99603]");
    assertThat(history.get(99603L).path("firstGroupSkuIds").toString()).isEqualTo("[99601]");

    jdbc.update("""
        UPDATE accessory_product_variants
        SET spec_group_ids=JSON_OBJECT('color','original-group','size','original-size')
        WHERE id=99601
        """);
    var downstream = specChanges.editorTasks(KIND, 99601L, 0L).stream()
        .filter(task -> task.skuId() == 99601L).findFirst().orElseThrow();
    assertThat(downstream.snapshot().path("variant").path("specGroupIds").path("color").asText())
        .isEqualTo("original-group");

    jdbc.update("""
        INSERT INTO accessory_product_variants
          (id,accessory_product_id,variant_label,display_mode,sales_attributes,stock,sku_order)
        VALUES (99605,99601,'选项2 / 10063','layered','{"color":"选项2","size":"10063"}',1,5)
        """);
    var addedSibling = new AccessoryProductVariant();
    addedSibling.setId(99605L);
    addedSibling.setSalesAttributes(Map.of("color", "选项2", "size", "10063"));
    addedSibling.setRemovalPeerSkuIds(List.of(99604L));
    var beforeSavingSibling = json.readTree("""
        {"规格维度":[{"key":"color"},{"key":"size"}],
          "销售规格":[{"skuId":99604,"salesAttributes":{"color":"选项2","size":"10061"}}]}
        """);
    specChanges.sourceSaved(KIND, 99601L, java.util.Set.of(99605L), java.util.Set.of(99604L),
        true, true, false, beforeSavingSibling, List.of(), List.of(addedSibling), Map.of());
    var removed = specChanges.sourceHistory(KIND, 99601L).stream().filter(task -> task.skuId() == 99604L).findFirst().orElseThrow();
    assertThat(removed.snapshot().path("firstGroupSkuIds").toString()).isEqualTo("[99605]");
    assertThat(removed.snapshot().path("peerSkuIds").toString()).isEqualTo("[]");
  }

  @Test
  @Transactional
  void removedSpecsRetainPeersFromTheirOwnGenerationIncludingLegacyArchives() throws Exception {
    salePriceFixture();
    jdbc.update("""
        UPDATE accessory_product_variants SET display_mode='layered',sku_order=id-99600,
          sales_attributes='{"size":"10003"}',created_at='2026-01-01 10:00:00' WHERE accessory_product_id=99601
        """);
    var json = new com.fasterxml.jackson.databind.ObjectMapper();
    var before = json.readTree("""
        {"规格维度":[{"key":"size","name":"尺寸","values":["10003"]}],
          "销售规格":[{"skuId":99601,"salesAttributes":{"size":"10003"}},
                      {"skuId":99602,"salesAttributes":{"size":"10003"}}]}
        """);
    specChanges.sourceSaved(KIND, 99601L, java.util.Set.of(), java.util.Set.of(99601L),
        true, true, false, before, List.of());
    assertThat(specChanges.sourceHistory(KIND, 99601L).getFirst().snapshot().path("peerSkuIds").toString())
        .isEqualTo("[99602]");
    jdbc.update("""
        UPDATE accessory_product_variants
        SET deleted_snapshot=JSON_REMOVE(deleted_snapshot,'$.peerSkuIds'),updated_at='2026-01-01 11:00:00'
        WHERE id=99601
        """);
    jdbc.update("""
        UPDATE catalog_spec_tasks SET snapshot=JSON_REMOVE(snapshot,'$.peerSkuIds')
        WHERE product_kind=? AND product_id=99601 AND sku_id=99601 AND store_id=0
        """, "accessory");
    jdbc.update("""
        INSERT INTO accessory_product_variants
          (id,accessory_product_id,variant_label,display_mode,sales_attributes,stock,sku_order,created_at)
        VALUES(99603,99601,'10003','layered','{"size":"10003"}',1,3,'2026-01-01 12:00:00')
        """);
    assertThat(specChanges.sourceHistory(KIND, 99601L).getFirst().snapshot().path("peerSkuIds").toString())
        .isEqualTo("[99602]");
    assertThat(specChanges.editorTasks(KIND, 99601L, 0).getFirst().snapshot().path("peerSkuIds").toString())
        .isEqualTo("[99602]");
  }

  @Test
  @Transactional
  void newSkuAndRemovedSnapshotAreHandledByEachStoreIndependently() throws Exception {
    Long first = salePriceFixture();
    products.saveEdit(first,99601L,saleInputs("manual"));
    identity(99602L);
    Long second = products.select(List.of(99601L)).getFirst().productId();
    var event = addSupplySku();
    supplyEditAudit.record(event.product(),event.context(),event.after());
    specChanges.finishOperations(KIND,99601,List.of(99603L),List.of());
    var removalAudit = supplyEditAudit.prepare(event.product(), event.after());
    specChanges.sourceSaved(KIND,99601,java.util.Set.of(),java.util.Set.of(99601L),true,true,false,removalAudit.before(),removalAudit.stores());
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct remaining = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    supplyEditAudit.record(remaining, removalAudit, accessoryLogs.snapshot(remaining, false));
    var json = new com.fasterxml.jackson.databind.ObjectMapper();
    var sourceLog = json.readTree(jdbc.queryForObject("""
        SELECT change_details FROM accessory_operation_logs
        WHERE product_id=99601 AND business_client_code='supply-chain' AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1
        """, String.class));
    assertThat(sourceLog.at("/销售规格/before/0/skuId").asLong()).isEqualTo(99601L);
    assertThat(sourceLog.at("/销售规格/after/0/specRemoval").asText()).isEqualTo("handled");

    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(99611,'另一层级',2)");
    identity(99602L);
    jdbc.update("""
        UPDATE catalog_spec_tasks SET snapshot=JSON_SET(snapshot,'$.variant.priceMode','auto','$.variant.saleCoefficient',9)
        WHERE product_kind=? AND product_id=99601 AND store_id=99602 AND sku_id=99601
        """, "accessory");
    assertThat(products.detail(second).specChanges().getFirst().snapshot().at("/variant/salePrice").isNull()).isTrue();
    priceRules.savePriceBatch("accessory", List.of(99603L), new BigDecimal("2"));
    jdbc.update("UPDATE store_accessory_products SET store_category_id=99603 WHERE store_id=99602 AND accessory_product_id=?", second);
    jdbc.update("UPDATE stores SET store_level_id=99611 WHERE id=99602");

    upstreamIdentity("supply-chain");
    var editArchived = new AccessoryProduct();
    editArchived.setExpectedSpecRevision(accessoryProducts.getById(99601L).getSpecRevision());
    var guide = new AccessoryProductGuidePrice();
    guide.setSkuId(99601L);
    guide.setCostPrice(BigDecimal.TEN);
    guide.setPriceCoefficient(new BigDecimal("3.2"));
    guide.setPrice(new BigDecimal("32"));
    guide.setPriceSource("manual");
    editArchived.setGuidePrices(List.of(guide));
    editArchived.setMarkupPrices(pricingLevels.listOperationalPricingLevels().stream().map(level -> {
      var price = new AccessoryProductPrice();
      price.setSkuId(99601L);
      price.setStoreLevelId(level.id());
      price.setCostPrice(BigDecimal.TEN);
      price.setPriceCoefficient(new BigDecimal(level.id() == 99601L ? "15" : "27"));
      price.setPrice(new BigDecimal(level.id() == 99601L ? "150" : "270"));
      price.setPriceSource("manual");
      return price;
    }).toList());
    assertThatThrownBy(() -> accessoryProducts.updateOperationWithDetails(99601L,editArchived,true))
        .isInstanceOf(IllegalArgumentException.class);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_variants WHERE id=99601 AND spec_deleted=TRUE",Long.class)).isOne();
    specChanges.finishOperations(KIND,99601,List.of(99603L),List.of());
    identity(99601L);
    var local = products.detail(first);
    assertThat(local.specChanges()).hasSize(2);
    var removed = local.specChanges().stream().filter(t -> t.skuId()==99601).findFirst().orElseThrow();
    assertThat(removed.supplierRemoved()).isTrue();
    assertThat(removed.operationsRemoved()).isFalse();
    assertThat(removed.snapshot().path("variant").path("salePrice").decimalValue()).isEqualByComparingTo("125");
    assertThat(removed.snapshot().path("variant").has("costPrice")).isFalse();
    var storeEdit = new StoreAccessoryProductService.SalePriceInput(
        99601L, new BigDecimal("135"), "manual", new BigDecimal("1.35"));
    var editedStore = products.saveEdit(first, 99601L, List.of(storeEdit), local.specRevision(), List.of());
    var storeArchive = editedStore.specChanges().getFirst();
    assertThat(storeArchive.handled()).isFalse();
    assertThat(storeArchive.snapshot().at("/variant/salePrice").decimalValue()).isEqualByComparingTo("135");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_sale_prices WHERE store_id=99601 AND product_id=? AND sku_id=99601",
        Integer.class, first)).isZero();
    var result = products.saveEdit(first,null,List.of(),editedStore.specRevision(),List.of(99601L));
    assertThat(result.specChanges()).extracting(CatalogSpecChanges.Task::skuId).containsExactly(99601L, 99603L);
    assertThat(result.specChanges().getFirst().handled()).isTrue();
    assertThat(result.specChanges().getFirst().snapshot().at("/tiers/0/price").decimalValue()).isEqualByComparingTo("100");
    var storeLog = json.readTree(jdbc.queryForObject("""
        SELECT change_details FROM store_accessory_operation_logs
        WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1
        """, String.class, first));
    assertThat(storeLog.at("/销售规格/before/0/specRemoval").asText()).isEqualTo("pending");
    assertThat(storeLog.at("/销售规格/after/0/specRemoval").asText()).isEqualTo("handled");
    assertThat(storeLog.at("/销售规格/after/0").has("costPrice")).isFalse();
    assertThat(storeLog.at("/销售规格/before")).noneMatch(row -> row.path("skuId").asLong() == 99603L);
    assertThat(storeLog.at("/销售规格/after")).noneMatch(row -> row.path("skuId").asLong() == 99603L);
    assertThat(storeLog.at("/销售规格/before/0/salePrice").decimalValue()).isEqualByComparingTo("135");
    assertThat(storeLog.at("/销售规格/after/0/salePrice").decimalValue()).isEqualByComparingTo("135");
    assertThat(storeLog.at("/总库存/before").asLong()).isEqualTo(3);
    assertThat(storeLog.at("/总库存/after").asLong()).isEqualTo(1);
    assertThatThrownBy(() -> products.saveEdit(first,99601L,List.of(storeEdit),result.specRevision(),List.of()))
        .hasMessage(CatalogSpecChanges.STALE);
    assertThat(products.detail(first).specChanges().getFirst().handled()).isTrue();
    assertThat(result.skus()).extracting(sku -> sku.skuId()).doesNotContain(99601L);
    assertThatThrownBy(() -> products.saveEdit(first,null,List.of(),result.specRevision(),List.of(99601L)))
        .hasMessage(CatalogSpecChanges.STALE);
    identity(99602L);
    var other = products.detail(second);
    assertThat(other.specChanges()).hasSize(2);
    var secondStoreRemoval = other.specChanges().getFirst();
    assertThat(secondStoreRemoval.handled()).isFalse();
    // The second store has switched levels. Its former tier must not be exposed.
    assertThat(secondStoreRemoval.snapshot().at("/tiers")).isEmpty();
    assertThat(secondStoreRemoval.snapshot().at("/variant/salePrice").isNull()).isTrue();
    var storedArchive = json.readTree(jdbc.queryForObject("""
        SELECT snapshot FROM catalog_spec_tasks
        WHERE product_kind=? AND product_id=99601 AND store_id=99602 AND sku_id=99601
        """, String.class, "accessory"));
    assertThat(storedArchive.at("/variant/salePrice").isNull()).isTrue();
    assertThatThrownBy(() -> products.saveEdit(first,null,List.of(),result.specRevision(),List.of(99603L)))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void supplySyncPreservesExistingManualEmptySkuAndLastEffectivePriceWhenTierIsRemoved() {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, saleInputs("auto"));
    jdbc.update("DELETE FROM store_accessory_sale_prices WHERE product_id=? AND sku_id=99602", listing);
    jdbc.update("UPDATE accessory_product_prices SET price=120 WHERE sku_id=99601");
    sqlSession.clearCache();
    var event = addSupplySku();
    jdbc.update("DELETE FROM accessory_product_prices WHERE sku_id=99601");
    sqlSession.clearCache();
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct updated = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    supplyEditAudit.record(updated, event.context(), accessoryLogs.snapshot(updated, false));
    identity(99601L);
    var skus = products.detail(listing).skus();
    assertThat(skus).extracting(sku -> sku.priceMode()).containsExactly("auto", "manual");
    assertThat(skus.getFirst().salePrice()).isEqualByComparingTo("180");
    assertThat(skus.getFirst().saleCoefficient()).isEqualByComparingTo("1.50");
    assertThat(skus.get(1).salePrice()).isNull();
    assertThat(skus.get(1).saleCoefficient()).isNull();
    assertThat(skus).extracting(sku -> sku.skuId()).doesNotContain(99603L);
  }

  @Test
  @Transactional
  void supplyPriceChangeKeepsSellingStatusWhenStorePriceCannotBeCalculated() {
    Long listing = salePriceFixture();
    jdbc.update("UPDATE store_accessory_products SET status='selling' WHERE accessory_product_id=?", listing);
    upstreamIdentity("supply-chain");
    var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
    AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    var context = supplyEditAudit.prepare(product, accessoryLogs.snapshot(product, false));
    jdbc.update("UPDATE accessory_product_prices SET price=125 WHERE sku_id=99601");
    sqlSession.clearCache();
    product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
    supplyEditAudit.record(product, context, accessoryLogs.snapshot(product, false));
    identity(99601L);
    var updated = products.detail(listing);
    assertThat(updated.status()).isEqualTo("selling");
    assertThat(updated.skus().getFirst().salePrice()).isNull();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='OFF_SHELF'", Integer.class, listing)).isZero();
  }

  @Test
  @Transactional
  void supplySynchronizationRollsBackNewSkuPricesStatusAndLogsTogether() throws Exception {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, saleInputs("manual"));
    jdbc.update("UPDATE store_accessory_products SET status='selling' WHERE accessory_product_id=?", listing);
    jdbc.update("DELETE FROM store_price_rules WHERE store_id=99601 AND kind='price'");
    var connection = org.springframework.jdbc.datasource.DataSourceUtils.getConnection(jdbc.getDataSource());
    var savepoint = connection.setSavepoint();
    var event = addSupplySku();
    supplyEditAudit.record(event.product(), event.context(), event.after());
    assertThat(jdbc.queryForObject("SELECT status FROM store_accessory_products WHERE accessory_product_id=?", String.class, listing)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='OFF_SHELF'", Integer.class, listing)).isZero();
    assertThat(specChanges.tasks(KIND,99601,0)).hasSize(1);
    connection.rollback(savepoint);
    sqlSession.clearCache();
    assertThat(specChanges.tasks(KIND,99601,0)).isEmpty();
    assertThat(jdbc.queryForObject("SELECT status FROM store_accessory_products WHERE accessory_product_id=?", String.class, listing)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_variants WHERE id=99603", Integer.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='OFF_SHELF'", Integer.class, listing)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=99601 AND operation_type IN ('UPDATE','SOURCE_UPDATE')", Integer.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT sale_price FROM store_accessory_sale_prices WHERE store_id=99601 AND product_id=? AND sku_id=99601", BigDecimal.class, listing)).isEqualByComparingTo("125");
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"+08:00", "+00:00"})
  @Transactional
  void supplyEditUsesOneInstantWithEachClientTimeContract(String databaseZone) {
    jdbc.execute("SET SESSION time_zone='" + databaseZone + "'");
    try {
      Long listing = salePriceFixture();
      upstreamIdentity("supply-chain");
      var target = org.springframework.test.util.AopTestUtils.<AccessoryProductService>getUltimateTargetObject(accessoryProducts);
      AccessoryProduct product = org.springframework.test.util.ReflectionTestUtils.invokeMethod(target, "attachDetails", accessoryProducts.getById(99601L));
      var before = accessoryLogs.snapshot(product, false);
      var context = supplyEditAudit.prepare(product, before);
      var start = jdbc.queryForObject("SELECT UTC_TIMESTAMP", (row, index) -> row.getObject(1, java.time.LocalDateTime.class));
      product.setName("时间校验商品");
      var after = new java.util.LinkedHashMap<>(before);
      after.put("商品名称", product.getName());
      supplyEditAudit.record(product, context, after);
      var end = jdbc.queryForObject("SELECT UTC_TIMESTAMP", (row, index) -> row.getObject(1, java.time.LocalDateTime.class));
      var utc = jdbc.queryForObject("SELECT operated_at FROM accessory_operation_logs WHERE product_id=99601 AND operation_type='UPDATE' AND business_client_code='supply-chain'", (row,index) -> row.getObject(1,java.time.LocalDateTime.class));
      assertThat(utc).isBetween(start,end);
      identity(99601L);
      assertThat(products.logPage(null,"SOURCE_UPDATE",null,null,null,1,20).total()).isZero();
    } finally { jdbc.execute("SET SESSION time_zone='SYSTEM'"); }
  }

  @Test
  @Transactional
  void detachedOperationsPreservesBothStoreModesAndPricingBasis() {
    long listing=salePriceFixture();
    products.saveEdit(listing,99601L,List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L,new BigDecimal("150.00"),"auto",new BigDecimal("1.50")),
        new StoreAccessoryProductService.SalePriceInput(99602L,new BigDecimal("115.00"),"manual",BigDecimal.ONE)));
    priceRules.savePriceBatch("accessory",List.of(99602L),new BigDecimal("1.30"));
    upstreamIdentity("admin");
    jdbc.update("UPDATE accessory_products SET status='recycle' WHERE id=99601");
    assertThatThrownBy(() -> lifecycle.purgeOperations(AccessoryLifecycleService.Kind.ACCESSORY,99601L)).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    identity(99601L);
    products.setBatchCategory(listing,99602L,state->assertThat(state).isEqualTo("warehouse"));
    var items=products.detail(listing).skus();
    assertThat(items.get(0).priceMode()).isEqualTo("auto");
    assertThat(items.get(0).salePrice()).isEqualByComparingTo("130.00");
    assertThat(items.get(1).priceMode()).isEqualTo("manual");
    assertThat(items.get(1).salePrice()).isEqualByComparingTo("115.00");
  }

  @Test
  @Transactional
  void clearRecyclePreservesReselectionAfterCollectingItsCandidates() {
    long productId = salePriceFixture();
    var previous = products.changeStatus(productId, "recycle", null, null);
    StoreAccessoryProductService clearing = org.mockito.Mockito.spy(org.springframework.test.util.AopTestUtils
        .<StoreAccessoryProductService>getUltimateTargetObject(products));
    // Replace the original selection after the candidate query, before the purge acquires its row lock.
    org.mockito.Mockito.doAnswer(invocation -> {
      products.purge(productId);
      products.select(List.of(productId));
      products.changeStatus(productId, "recycle", null, null);
      return invocation.callRealMethod();
    }).when(clearing).purge(org.mockito.ArgumentMatchers.eq(productId),
        org.mockito.ArgumentMatchers.nullable(String.class));

    assertThatThrownBy(clearing::clearRecycle).isInstanceOf(IllegalArgumentException.class)
        .hasMessageContaining("重新选入");
    var replacement = products.detail(productId);
    assertThat(replacement.editVersion()).isNotEqualTo(previous.editVersion());
    assertThat(replacement.localStatus()).isEqualTo("recycle");
  }

  @Test
  @Transactional
  void allHeldStatesShareStockOutAndOnlyExistingRecycleItemsAreCleared() {
    long listing=salePriceFixture();
    products.changeStatus(listing,"recycle",null,null);
    var before=products.detail(listing);
    ProductStockState.ACCESSORY.changing(jdbc,99601L,3,0);
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=99601");
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE accessory_product_id=99601");
    products.clearRecycle();
    assertThat(products.detail(listing).effectiveStatus()).isEqualTo("soldOut");
    assertThat(products.detail(listing).localStatus()).isEqualTo("recycle");
    assertThat(products.detail(listing).upstreamStates()).isEqualTo(before.upstreamStates());
    ProductStockState.ACCESSORY.changing(jdbc,99601L,0,1);
    jdbc.update("UPDATE accessory_products SET total_stock=1 WHERE id=99601");
    jdbc.update("UPDATE accessory_product_variants SET stock=1 WHERE id=99601");
    assertThat(products.detail(listing).effectiveStatus()).isEqualTo("recycle");
    products.clearRecycle();
    assertThatThrownBy(()->products.detail(listing)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void identicalMerchantCodesHaveDistinctSelectionsAndSkuPrices() {
    long original=salePriceFixture();
    jdbc.update("UPDATE accessory_products SET sku='可重复编码' WHERE id=99601");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(99611,'同编码商品','可重复编码',3,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,stock,variant_label,cost_price) VALUES(99611,99611,3,'另一个规格',5)");
    SupplyCatalogFixture.ready(jdbc,"accessory",99601,99611,99601);
    var additional=products.select(List.of(99611L)).getFirst();
    assertThat(additional.productId()).isNotEqualTo(original);
    assertThat(additional.productId()).isEqualTo(99611L);
    assertThat(additional.skus()).extracting(sku->sku.skuId()).containsExactly(99611L);
    assertThat(additional.skus().getFirst().costPrice()).isEqualByComparingTo("7.50");
    assertThat(products.detail(original).skus().getFirst().costPrice()).isEqualByComparingTo("100.00");
  }

  private Long salePriceFixture() {
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(99601,'售价级别',1)");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(99601,1,'售价甲店','cityPartner',99601,'enabled'),(99602,1,'售价乙店','cityPartner',99601,'enabled')");
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,name,status) VALUES(99601,99601,'accessory','有系数','enabled'),(99602,99601,'accessory','无系数','enabled'),(99603,99602,'accessory','他店分类','enabled'),(99604,99601,'finished','配件分类','enabled')");
    jdbc.update("INSERT INTO accessory_products(id,name,total_stock,status,source_status,operations_deleted) VALUES(99601,'售价商品',3,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99601,99601,'规格一',2,10),(99602,99601,'规格二',1,20)");
    jdbc.update("INSERT INTO accessory_product_prices(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(99601,99601,'规格一',99601,'售价级别',1,10,100,'manual'),(99601,99602,'规格二',99601,'售价级别',1,20,200,'manual')");
    jdbc.update("INSERT INTO accessory_product_guide_prices(accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price) VALUES(99601,99601,'规格一',2,10,20),(99601,99602,'规格二',2,20,40)");
    identity(99601L);
    priceRules.savePriceBatch("accessory", List.of(99601L), new BigDecimal("1.50"));
    return products.select(List.of(99601L)).getFirst().productId();
  }

  @Test
  @Transactional
  void unpricedSelectionDefaultsToFollowingAndUsesTheFirstCategoryCoefficient() {
    Long id = salePriceFixture();
    assertThat(products.detail(id).skus()).allSatisfy(sku -> {
      assertThat(sku.priceMode()).isEqualTo("auto");
      assertThat(sku.salePrice()).isNull();
      assertThat(sku.saleCoefficient()).isNull();
    });
    var following = List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, null, "auto", null, true),
        new StoreAccessoryProductService.SalePriceInput(99602L, null, "auto", null, true));
    assertThatThrownBy(() -> products.saveEdit(id, 99602L, following)).hasMessage("请输入商品售价");
    assertThat(products.detail(id).storeCategoryId()).isNull();
    var priced = products.saveEdit(id, 99601L, following);
    assertThat(priced.skus()).extracting(sku -> sku.salePrice().toPlainString()).containsExactly("150.00", "300.00");
    assertThat(priced.skus()).allSatisfy(sku -> {
      assertThat(sku.priceMode()).isEqualTo("auto");
      assertThat(sku.saleCoefficient()).isEqualByComparingTo("1.50");
    });
  }

  @Test
  @Transactional
  void manualSkuCoefficientPersistsIndependentlyAndAutoRestoresCategoryCoefficient() throws Exception {
    Long id = salePriceFixture();
    products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, new BigDecimal("180"), "manual", new BigDecimal("1.80")),
        new StoreAccessoryProductService.SalePriceInput(99602L, new BigDecimal("500"), "manual", new BigDecimal("2.50"))));
    assertThat(products.detail(id).skus()).extracting(sku -> sku.saleCoefficient().toPlainString()).containsExactly("1.80", "2.50");
    var editSnapshot = new com.fasterxml.jackson.databind.ObjectMapper().readTree(jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1", String.class, id));
    assertThat(editSnapshot.has("SKU 99601")).isFalse();
    assertThat(editSnapshot.path("销售规格").path("after").size()).isEqualTo(2);
    assertThat(editSnapshot.path("销售规格").path("after").get(0).path("variantLabel").asText()).isEqualTo("规格一");
    assertThat(editSnapshot.path("销售规格").path("after").get(0).path("saleCoefficient").decimalValue()).isEqualByComparingTo("1.80");
    assertThat(editSnapshot.path("销售规格").path("after").get(0).path("salePrice").decimalValue()).isEqualByComparingTo("180");
    assertThat(editSnapshot.path("销售规格").path("before").get(0).path("salePrice").isNull()).isTrue();
    assertThat(editSnapshot.path("层级价格").path("after").get(0).path("price").decimalValue()).isEqualByComparingTo("100");
    assertThat(editSnapshot.toString()).doesNotContain("costPrice", "供应商");
    assertThat(priceRules.list("price", "accessory").getFirst().coefficient()).isEqualByComparingTo("1.50");
    Long editLogCount = jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='UPDATE'", Long.class, id);
    assertThat(editLogCount).isEqualTo(1L);
    products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, new BigDecimal("180.00"), "manual", new BigDecimal("1.8")),
        new StoreAccessoryProductService.SalePriceInput(99602L, new BigDecimal("500.00"), "manual", new BigDecimal("2.5"))));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_accessory_operation_logs WHERE accessory_product_id=? AND operation_type='UPDATE'", Long.class, id)).isEqualTo(editLogCount);
    products.saveEdit(id, 99601L, saleInputs("auto"));
    assertThat(products.detail(id).skus()).allSatisfy(sku -> assertThat(sku.saleCoefficient()).isEqualByComparingTo("1.50"));
    assertThatThrownBy(() -> products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, BigDecimal.ONE, "manual", new BigDecimal("-1")),
        new StoreAccessoryProductService.SalePriceInput(99602L, BigDecimal.ONE, "manual", null)))).isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  @Transactional
  void editLogKeepsOnlyChangedSkuWithCompleteHistoricalColumnsAndFieldOrder() throws Exception {
    Long id = salePriceFixture();
    jdbc.update("UPDATE accessory_products SET attribute_display_order=? WHERE id=99601", "{\"sales\":[\"attribute_2\",\"attribute_1\"]}");
    sqlSession.clearCache();
    products.saveEdit(id, 99601L, saleInputs("auto"));
    products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, new BigDecimal("200"), "manual", new BigDecimal("2")),
        new StoreAccessoryProductService.SalePriceInput(99602L, null, "auto", null)));
    var snapshot = new com.fasterxml.jackson.databind.ObjectMapper().readTree(jdbc.queryForObject("SELECT change_details FROM store_accessory_operation_logs WHERE store_id=99601 AND accessory_product_id=? AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1", String.class, id));
    for (String field : List.of("销售规格", "指导价", "层级价格")) {
      assertThat(snapshot.path(field).path("before").size()).isEqualTo(1);
      assertThat(snapshot.path(field).path("after").size()).isEqualTo(1);
      assertThat(snapshot.path(field).path("after").get(0).path("skuId").asLong()).isEqualTo(99601L);
    }
    assertThat(snapshot.path("销售规格").path("before").get(0).path("salePrice").decimalValue()).isEqualByComparingTo("150");
    assertThat(snapshot.path("销售规格").path("after").get(0).path("salePrice").decimalValue()).isEqualByComparingTo("200");
    assertThat(snapshot.path("字段顺序").path("after").path("sales").get(0).asText()).isEqualTo("attribute_2");
    jdbc.update("UPDATE accessory_product_prices SET price=999 WHERE sku_id=99601");
    assertThat(snapshot.path("层级价格").path("after").get(0).path("price").decimalValue()).isEqualByComparingTo("100");
  }

  @Test
  @Transactional
  void editRequiresCoefficientAndPriceEvenWithoutStock() {
    Long id = salePriceFixture();
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE id IN (99601,99602)");
    assertThatThrownBy(() -> products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, BigDecimal.ONE, "manual", null),
        new StoreAccessoryProductService.SalePriceInput(99602L, BigDecimal.ONE, "manual", BigDecimal.ONE)))).hasMessage("请输入系数");
    assertThatThrownBy(() -> products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, null, "manual", BigDecimal.ONE),
        new StoreAccessoryProductService.SalePriceInput(99602L, BigDecimal.ONE, "manual", BigDecimal.ONE)))).hasMessage("请输入商品售价");
    assertThat(products.detail(id).skus()).allSatisfy(sku -> assertThat(sku.salePrice()).isNull());
  }

  private List<StoreAccessoryProductService.SalePriceInput> saleInputs(String mode) {
    return List.of(new StoreAccessoryProductService.SalePriceInput(99601L, new BigDecimal("125"), mode, new BigDecimal("1.25")),
        new StoreAccessoryProductService.SalePriceInput(99602L, new BigDecimal("250"), mode, new BigDecimal("1.25")));
  }

  @Test
  @Transactional
  void batchCategoryPreservesManualEmptyPricesAndResumesFollowingAtConfiguredLeaf() throws Exception {
    Long id = salePriceFixture();
    java.util.function.Consumer<String> warehouse = state -> assertThat(state).isEqualTo("warehouse");
    products.setBatchCategory(id, 99602L, warehouse);
    jdbc.update("UPDATE store_accessory_sale_prices SET price_mode='manual' WHERE product_id=?", id);
    var empty = List.of(new StoreAccessoryProductService.SalePriceInput(99601L, null, "manual", null),
        new StoreAccessoryProductService.SalePriceInput(99602L, null, "manual", null));
    products.saveEdit(id, 99601L, empty);
    products.setBatchCategory(id, 99602L, warehouse);
    products.setBatchCategory(id, 99601L, warehouse);
    assertThat(products.detail(id).skus()).allSatisfy(sku -> {
      assertThat(sku.salePrice()).isNull();
      assertThat(sku.saleCoefficient()).isNull();
      assertThat(sku.priceMode()).isEqualTo("manual");
    });
    products.saveEdit(id, 99601L, List.of(saleInputs("auto").getFirst(), saleInputs("manual").getLast()));
    products.setBatchCategory(id, 99602L, warehouse);
    var frozen = products.detail(id).skus().getFirst();
    assertThat(frozen.priceMode()).isEqualTo("auto");
    assertThat(frozen.salePrice()).isEqualByComparingTo("150");
    assertThat(frozen.saleCoefficient()).isEqualByComparingTo("1.50");
    priceRules.savePriceBatch("accessory", List.of(99601L), new BigDecimal("2.00"));
    products.setBatchCategory(id, 99601L, warehouse);
    assertThat(products.detail(id).skus()).extracting(sku -> sku.priceMode()).containsExactly("auto", "manual");
    assertThat(products.detail(id).skus()).extracting(sku -> sku.salePrice().toPlainString()).containsExactly("200.00", "250.00");
    assertThatThrownBy(() -> products.setBatchCategory(id, 99603L, warehouse)).isInstanceOf(IllegalArgumentException.class);
    identityWithPermissions(99601L, "store.accessory-management.all.view", "store.accessory-management.warehouse.batch-set-category");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admin/store-accessory-products/batch-set-category")
        .contentType("application/json").content("{\"categoryId\":99602,\"tab\":\"all\",\"ids\":[" + id + "]}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @Transactional
  void categoryOnlyEditUsesTheLatestSkuPricesAndModes() {
    Long listing = salePriceFixture();
    products.saveEdit(listing, 99601L, List.of(saleInputs("manual").getFirst(), saleInputs("auto").getLast()));
    // An earlier editor session still shows the opposite pricing modes.
    products.saveEdit(listing, 99602L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, BigDecimal.ONE, "auto", BigDecimal.ONE, true),
        new StoreAccessoryProductService.SalePriceInput(99602L, BigDecimal.ONE, "manual", BigDecimal.ONE, true)));
    var skus = products.detail(listing).skus();
    assertThat(skus).extracting(item -> item.priceMode()).containsExactly("manual", "auto");
    assertThat(skus).extracting(item -> item.salePrice().toPlainString()).containsExactly("125.00", "300.00");
    assertThat(skus).extracting(item -> item.saleCoefficient().toPlainString()).containsExactly("1.25", "1.50");
  }

  @Test
  @Transactional
  void batchRepricesSellingSkusAndPreservesPriceWhenTierPriceIsMissing() throws Exception {
    Long id = salePriceFixture();
    jdbc.update("UPDATE accessory_product_guide_prices SET price_coefficient=3,price=cost_price*3 WHERE accessory_product_id=99601");
    sqlSession.clearCache();
    products.setBatchCategory(id, 99602L, state -> assertThat(state).isEqualTo("warehouse"));
    assertThat(products.detail(id).skus()).allSatisfy(sku -> {
      assertThat(sku.priceMode()).isEqualTo("auto");
      assertThat(sku.salePrice()).isNull();
    });
    products.setBatchCategory(id, 99601L, state -> assertThat(state).isEqualTo("warehouse"));
    assertThat(products.detail(id).skus()).extracting(sku -> sku.salePrice().toPlainString()).containsExactly("150.00", "300.00");
    products.changeStatus(id, "selling", null, null);
    priceRules.savePriceBatch("accessory", List.of(99602L), new BigDecimal("2.00"));
    jdbc.update("DELETE FROM accessory_product_prices WHERE sku_id=99602");
    sqlSession.clearCache();
    identityWithPermissions(99601L, "store.accessory-management.selling.view", "store.accessory-management.selling.batch-set-category");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/admin/store-accessory-products/batch-set-category")
        .contentType("application/json").content(new com.fasterxml.jackson.databind.ObjectMapper().writeValueAsBytes(
            java.util.Map.of("categoryId", 99602, "tab", "selling", "ids", List.of(id,99999999L),
                "editVersions", java.util.Map.of(id, products.detail(id).editVersion(), 99999999L, "stale")))))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.successCount").value(1))
        .andExpect(jsonPath("$.data.failureCount").value(1)).andExpect(jsonPath("$.data.failures[0].id").value(99999999));
    var result = products.detail(id);
    assertThat(result.storeCategoryId()).isEqualTo(99602L);
    assertThat(result.status()).isEqualTo("selling");
    assertThat(result.skus()).extracting(sku -> sku.priceMode()).containsExactly("auto", "auto");
    assertThat(result.skus()).extracting(sku -> sku.saleCoefficient().toPlainString()).containsExactly("2.00", "1.50");
    assertThat(result.skus()).extracting(sku -> sku.salePrice().toPlainString()).containsExactly("200.00", "300.00");
  }

  @Test
  @Transactional
  void categoryPricingLogsOneEditWithBothFirstPricesAndSkipsRepeatSaveAndClear() throws Exception {
    Long id = salePriceFixture();
    products.setBatchCategory(id, 99602L, state -> assertThat(state).isEqualTo("warehouse"));
    int count = products.logs().size();
    priceRules.savePrices("accessory", List.of(
        new StorePriceRuleService.PriceChange(99601L, null),
        new StorePriceRuleService.PriceChange(99602L, new BigDecimal("2.00"))));
    var logs = products.logs();
    assertThat(logs).hasSize(count + 1);
    var log = logs.getFirst();
    assertThat(log.productId()).isEqualTo(id);
    assertThat(log.operationType()).isEqualTo("UPDATE");
    assertThat(log.operationSummary()).isEqualTo("从价格配置模块修改分类价格系数");
    assertThat(log.operatorName()).isEqualTo("门店测试员工");
    assertThat(log.afterStatus()).isEqualTo(log.beforeStatus()).isEqualTo("warehouse");
    var details = new com.fasterxml.jackson.databind.ObjectMapper().readTree(log.changeDetails());
    var sales = details.path("销售规格");
    assertThat(sales.path("before").size()).isEqualTo(2);
    assertThat(sales.path("after").size()).isEqualTo(2);
    for (int n = 0; n < 2; n++) {
      assertThat(sales.path("before").get(n).path("salePrice").isNull()).isTrue();
      assertThat(sales.path("before").get(n).path("saleCoefficient").isNull()).isTrue();
      assertThat(sales.path("after").get(n).path("salePrice").asInt()).isEqualTo(200 * (n + 1));
      assertThat(sales.path("after").get(n).path("saleCoefficient").asInt()).isEqualTo(2);
      assertThat(sales.path("after").get(n).path("priceMode").asText()).isEqualTo("auto");
    }
    priceRules.savePriceBatch("accessory", List.of(99602L), new BigDecimal("2"));
    products.saveEdit(id, 99602L, saleInputs("auto"));
    priceRules.clearPriceBatch("accessory", List.of(99602L));
    assertThat(products.logs()).hasSize(count + 1);
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("200");
  }

  @Test
  @Transactional
  void batchCoefficientLogsOnlyFollowingSkuWithEditColumnsInCurrentStore() throws Exception {
    Long id = salePriceFixture();
    jdbc.update("UPDATE accessory_products SET attribute_display_order=? WHERE id=99601", "{\"sales\":[\"attribute_2\",\"attribute_1\"]}");
    products.saveEdit(id, 99601L, List.of(saleInputs("manual").getFirst(), saleInputs("auto").getLast()));
    identity(99602L);
    products.select(List.of(id));
    products.setBatchCategory(id, 99603L, state -> {});
    var otherLogs = products.logs();
    identity(99601L);
    int count = products.logs().size();
    priceRules.savePriceBatch("accessory", List.of(99601L), new BigDecimal("3.00"));
    assertThat(products.logs()).hasSize(count + 1);
    var log = products.logs().getFirst();
    assertThat(log.operationSummary()).isEqualTo("从价格配置模块修改分类价格系数");
    var details = new com.fasterxml.jackson.databind.ObjectMapper().readTree(log.changeDetails());
    for (String field : List.of("销售规格", "指导价", "层级价格")) {
      for (String side : List.of("before", "after")) {
        assertThat(details.path(field).path(side).size()).isOne();
        assertThat(details.path(field).path(side).get(0).path("skuId").asLong()).isEqualTo(99602L);
      }
    }
    assertThat(details.path("字段顺序").path("after").path("sales").get(0).asText()).isEqualTo("attribute_2");
    var sales = details.path("销售规格");
    assertThat(sales.path("before").get(0).path("salePrice").asInt()).isEqualTo(300);
    assertThat(sales.path("after").get(0).path("salePrice").asInt()).isEqualTo(600);
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("125");
    products.saveEdit(id, 99601L, saleInputs("manual"));
    count = products.logs().size();
    priceRules.savePriceBatch("accessory", List.of(99601L), BigDecimal.ONE);
    assertThat(products.logs()).hasSize(count);
    identity(99602L);
    assertThat(products.logs()).isEqualTo(otherLogs);
    assertThat(products.detail(id).skus().getFirst().salePrice()).isNull();
  }

  @Test
  @Transactional
  void saleModesFollowCurrentPricesAndFreezeBeforeRulesOrCategoriesDisappear() {
    Long id = salePriceFixture();
    products.saveEdit(id, 99601L, saleInputs("auto"));
    assertThat(products.detail(id).skus()).extracting(sku -> sku.salePrice().toPlainString()).containsExactly("150.00", "300.00");
    jdbc.update("UPDATE accessory_product_prices SET price=120 WHERE sku_id=99601");
    sqlSession.clearCache();
    priceRules.savePriceBatch("accessory", List.of(99601L), new BigDecimal("2.00"));
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("240");
    priceRules.clearPriceBatch("accessory", List.of(99601L));
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("240");
    assertThat(products.detail(id).skus()).allSatisfy(sku -> assertThat(sku.priceMode()).isEqualTo("auto"));
    priceRules.savePriceBatch("accessory", List.of(99601L), new BigDecimal("3.00"));
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("360");
    storeCategories.updateStatus(99601L, "accessory", "disabled");
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("360");
    storeCategories.updateStatus(99601L, "accessory", "enabled");
    assertThat(products.detail(id).skus().getFirst().priceMode()).isEqualTo("auto");
    storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest("accessory", 99601L, "新增子分类", "enabled", true));
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("360");
    assertThat(products.detail(id).skus().getFirst().priceMode()).isEqualTo("auto");
    storeCategories.deleteCategory(99602L, "accessory");
  }

  @Test
  @Transactional
  void enablingGrandchildOpensOnlyItsBranchAndPreservesBothLevelsBeforeClearingCoefficients() {
    Long middleListing = salePriceFixture();
    Long root = 99601L;
    var middle = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", root, "二级分类", "enabled", true)).getId();
    var sibling = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", root, "同级分类", "enabled")).getId();
    var leaf = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", middle, "三级分类", "enabled")).getId();
    priceRules.savePriceBatch("accessory", List.of(leaf), new BigDecimal("3.00"));
    storeCategories.updateStatus(leaf, "accessory", "disabled");
    priceRules.savePriceBatch("accessory", List.of(middle), new BigDecimal("2.00"));
    products.saveEdit(middleListing, middle, List.of(saleInputs("auto").getFirst(), saleInputs("manual").getLast()));
    storeCategories.updateStatus(root, "accessory", "disabled");
    assertThat(storeCategories.hasPriceCoefficient(middle, "accessory")).isTrue();
    // Re-enable just the root path by creating an enabled child, then remove that child.
    var temporary = storeCategories.createCategory(new com.zdm.platform.store.StoreCategoryCreateRequest(
        "accessory", root, "临时分类", "enabled")).getId();
    storeCategories.deleteCategory(temporary, "accessory");
    priceRules.savePriceBatch("accessory", List.of(root), new BigDecimal("1.50"));

    jdbc.update("INSERT INTO accessory_products(id,name,total_stock,status,source_status,operations_deleted) VALUES(99605,'一级关联商品',1,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99605,99605,'一级规格',1,10)");
    jdbc.update("INSERT INTO accessory_product_prices(accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(99605,99605,'一级规格',99601,'售价级别',1,10,100,'manual')");
    SupplyCatalogFixture.ready(jdbc,"accessory",99601,99605,99601);
    Long rootListing = products.select(List.of(99605L)).getFirst().productId();
    products.saveEdit(rootListing, root, List.of(new StoreAccessoryProductService.SalePriceInput(99605L, null, "auto", null)));
    jdbc.update("UPDATE accessory_product_prices SET price=120 WHERE sku_id IN (99601,99605)");
    sqlSession.clearCache();

    storeCategories.updateStatus(leaf, "accessory", "enabled");
    for (Long node : List.of(root, middle, leaf))
      assertThat(storeCategories.requireCategory(node, "accessory").getStatus()).isEqualTo("enabled");
    assertThat(storeCategories.requireCategory(sibling, "accessory").getStatus()).isEqualTo("disabled");
    assertThat(storeCategories.hasPriceCoefficient(root, "accessory")).isFalse();
    assertThat(storeCategories.hasPriceCoefficient(middle, "accessory")).isFalse();
    assertThat(storeCategories.hasPriceCoefficient(leaf, "accessory")).isTrue();
    var rootSku = products.detail(rootListing).skus().getFirst();
    assertThat(rootSku.priceMode()).isEqualTo("auto");
    assertThat(rootSku.salePrice()).isEqualByComparingTo("180");
    assertThat(rootSku.saleCoefficient()).isEqualByComparingTo("1.50");
    var middleSkus = products.detail(middleListing).skus();
    assertThat(middleSkus).extracting(item -> item.priceMode()).containsExactly("auto", "manual");
    assertThat(middleSkus).extracting(item -> item.salePrice().toPlainString()).containsExactly("200.00", "250.00");
    assertThat(middleSkus).extracting(item -> item.saleCoefficient().toPlainString()).containsExactly("2.00", "1.25");
    products.setBatchCategory(middleListing, leaf, state -> assertThat(state).isEqualTo("warehouse"));
    assertThat(products.detail(middleListing).skus()).extracting(item -> item.salePrice().toPlainString())
        .containsExactly("360.00", "250.00");
  }

  @Test
  @Transactional
  void editIsAtomicScopedAndNeverWritesPublicFieldsOrInventsSalePrices() throws Exception {
    Long id = salePriceFixture();
    assertThat(products.detail(id).storeCategoryId()).isNull();
    assertThat(products.detail(id).skus()).allSatisfy(sku -> assertThat(sku.salePrice()).isNull());
    assertThatThrownBy(() -> products.checkShelf(id)).isInstanceOf(com.zdm.platform.common.OperationBlockedException.class)
        .hasMessage("请先选择门店分类并完善商品售价后再上架");
    assertThatThrownBy(() -> products.changeStatus(id, "selling", null, null))
        .hasMessage("请先选择门店分类并完善商品售价后再上架");
    for (Long category : List.of(99603L, 99604L)) {
      assertThatThrownBy(() -> products.saveEdit(id, category, saleInputs("manual"))).isInstanceOf(IllegalArgumentException.class);
    }
    assertThatThrownBy(() -> products.saveEdit(id, null, saleInputs("manual"))).hasMessage("请选择门店分类");
    assertThatThrownBy(() -> products.saveEdit(id, 99602L, saleInputs("auto"))).isInstanceOf(IllegalArgumentException.class);
    products.saveEdit(id, 99602L, saleInputs("manual"));
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("125");
    assertThatThrownBy(() -> products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, new BigDecimal("999"), "manual", new BigDecimal("9.99")),
        new StoreAccessoryProductService.SalePriceInput(99602L, new BigDecimal("-1"), "manual", BigDecimal.ONE)))).isInstanceOf(IllegalArgumentException.class);
    assertThat(products.detail(id).storeCategoryId()).isEqualTo(99602L);
    assertThat(products.detail(id).skus().getFirst().salePrice()).isEqualByComparingTo("125");
    assertThatThrownBy(() -> products.saveEdit(id, 99601L, List.of(
        new StoreAccessoryProductService.SalePriceInput(99601L, BigDecimal.ONE, "manual", null),
        new StoreAccessoryProductService.SalePriceInput(99601L, BigDecimal.ONE, "manual", null)))).isInstanceOf(IllegalArgumentException.class);
    identityWithPermissions(99601L, "store.accessory-management.warehouse.view");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/admin/store-accessory-products/" + id)
        .header("X-Edit-Version", products.detail(id).editVersion())
        .contentType("application/json").content("{\"storeCategoryId\":99602,\"skus\":[]}"))
        .andExpect(status().isForbidden());
    identity(99602L);
    assertThatThrownBy(() -> products.saveEdit(id, 99603L, saleInputs("manual"))).isInstanceOf(IllegalArgumentException.class);
    identityWithPermissions(99601L, "store.accessory-management.warehouse.edit");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/admin/store-accessory-products/" + id)
        .header("X-Edit-Version", products.detail(id).editVersion())
        .contentType("application/json").content("{\"storeCategoryId\":99602,\"name\":\"伪造名称\",\"storeId\":99602,\"skus\":[{\"skuId\":99601,\"salePrice\":100,\"saleCoefficient\":1,\"priceMode\":\"manual\"},{\"skuId\":99602,\"salePrice\":200,\"saleCoefficient\":1,\"priceMode\":\"manual\"}]}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("售价商品"));
    assertThatThrownBy(() -> storeCategories.deleteCategory(99602L, "accessory")).hasMessageContaining("已关联商品");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name IN ('store_accessory_role_price_overrides','store_accessory_role_price_configurations','store_accessory_guide_prices')", Long.class)).isZero();
  }

  private void upstreamIdentity(String clientCode) {
    CurrentIdentity identity = new CurrentIdentity(1L, 1L, 1L, null, clientCode, 1L, null,
        "上游测试人员", "all", List.of(), List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  private void identity(Long storeId) {
    CurrentIdentity identity = new CurrentIdentity(1L, 1L, 1L, null, "admin", 1L, storeId,
        "门店测试员工", "self", List.of("STORE_ADMIN"), List.of("self"));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  private void identityWithPermissions(Long storeId, String... permissions) {
    CurrentIdentity identity = new CurrentIdentity(1L, 1L, 1L, null, "admin", 1L, storeId,
        "门店测试员工", "self", List.of("STORE_ADMIN"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }
  @Test
  @org.springframework.transaction.annotation.Transactional
  void boundDefinitionNamesAndOrderSurviveLiveAttributeRenameInPoolAndSelectedDetails() throws Exception {
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(889961,1,'版本门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO product_categories(id,name,scope) VALUES(889961,'版本类目','accessory')");
    String definition="[{\"attributeId\":889961,\"name\":\"绑定版本原名\",\"attributeRole\":\"sales\",\"valueType\":\"text\",\"sortOrder\":1}]";
    jdbc.update("INSERT INTO category_template_versions(id,category_id,version_no,state,content) VALUES(889961,889961,1,'published',?)",definition);
    jdbc.update("INSERT INTO accessory_products(id,name,category_id,total_stock,status,source_status,operations_deleted,template_version_id,template_revision,attribute_template_snapshot,attribute_display_order) VALUES(889961,'版本商品',889961,3,'selling','selling',FALSE,889961,0,?,JSON_OBJECT('product',JSON_ARRAY(),'sales',JSON_ARRAY('attribute_889961')))",definition);
    jdbc.update("INSERT INTO product_attributes(id,name,scope,value_type,attribute_role) VALUES(889961,'当前名称','accessory','text','sales')");
    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price,sales_attributes) VALUES(889961,889961,'规格',3,10,JSON_OBJECT('attribute_889961','值'))");
    jdbc.update("INSERT INTO accessory_product_guide_prices(accessory_product_id,sku_id,variant_label,cost_price,price_coefficient,price) VALUES(889961,889961,'规格',10,2,20)");
    SupplyCatalogFixture.ready(jdbc,"accessory",889961,889961,889961);
    identity(889961L);
    assertThat(products.poolDetail(889961L).attributeNames()).containsEntry("attribute_889961","绑定版本原名");
    var selected=products.select(List.of(889961L)).getFirst();
    jdbc.update("UPDATE product_attributes SET name='再次改名' WHERE id=889961");
    var detail=products.detail(selected.productId());
    assertThat(detail.attributeNames()).containsEntry("attribute_889961","绑定版本原名");
    assertThat(detail.attributeDisplayOrder().get("sales")).containsExactly("attribute_889961");
  }

}

package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.zdm.platform.common.StoreLevelPricingDirectory;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers
class StoreSelectionApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("selection_api").withUsername("selection_api").withPassword("selection_api");
  @Autowired private JdbcTemplate jdbc;
  @Autowired private MockMvc mvc;
  @Autowired private StoreSelectionService service;
  @Autowired private StoreSelectionCatalog catalog;
  @Autowired private CatalogSpecChanges specChanges;
  @Autowired private PlatformTransactionManager transactions;
  @Autowired private FinishedProductService finishedProducts;
  @Autowired private AccessoryProductService accessoryProducts;
  @Autowired private StoreLevelPricingDirectory pricingLevels;
  @Autowired private ObjectMapper json;
  @DynamicPropertySource static void datasource(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url",MYSQL::getJdbcUrl);registry.add("spring.datasource.username",MYSQL::getUsername);registry.add("spring.datasource.password",MYSQL::getPassword);
  }
  @AfterEach void clear(){SecurityContextHolder.clearContext();}
  private void identity(String... permissions) {
    identity(69901L, permissions);
  }

  private void identity(long storeId, String... permissions) {
    var identity = new CurrentIdentity(1L, 1L, 1L, null, "admin", 1L, storeId,
        "选品员工", "self", List.of("STORE_ADMIN"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  @Test void authenticatedCatalogUsesRealPricesAndJoinCreatesOneWarehouseSnapshotAndLog() throws Exception {
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(69901,'选品级别',1)");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(69901,1,'选品门店','cityPartner',69901,'enabled')");
    jdbc.update("INSERT INTO finished_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(69901,'真实选品商品','center-real',5,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO finished_product_variants(id,finished_product_id,variant_label,stock,cost_price) VALUES(69901,69901,'白色',5,17)");
    jdbc.update("INSERT INTO finished_product_prices(finished_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(69901,69901,'白色',69901,'选品级别',1,17,100,'manual')");
    jdbc.update("INSERT INTO finished_product_guide_prices(finished_product_id,sku_id,variant_label,price_coefficient,cost_price,price) VALUES(69901,69901,'白色',1,17,300)");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(69901,'只读配件','center-accessory',5,'selling','selling',FALSE)");
    identity();mvc.perform(get("/api/admin/store-product-center/context")).andExpect(status().isForbidden());
    identity(StoreSelectionCatalog.FINISHED_PERMISSION);
    mvc.perform(get("/api/admin/store-product-center/context")).andExpect(status().isOk()).andExpect(jsonPath("$.data.key").value("1:69901:1")).andExpect(jsonPath("$.data.maintain.accessory").value(false));
    mvc.perform(get("/api/admin/store-product-center/products/accessory/69901").param("context","1:69901:1")).andExpect(status().isOk()).andExpect(jsonPath("$.data.product.canAdd").value(false));
    mvc.perform(post("/api/admin/store-product-center/selection").contentType("application/json").content("{\"context\":\"1:69901:1\",\"type\":\"accessory\",\"productId\":69901}")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/store-product-center/products/finished/69901").param("context","1:69901:1")).andExpect(status().isOk()).andExpect(jsonPath("$.data.information.skus[0].partnerPrice").value(100)).andExpect(jsonPath("$.data.information.skus[0].guidePrice").doesNotExist()).andExpect(jsonPath("$.data.information.skus[0].costPrice").doesNotExist());
    mvc.perform(post("/api/admin/store-product-center/selection").contentType("application/json").content("{\"context\":\"1:69901:1\",\"type\":\"finished\",\"productId\":69901}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(true));
    mvc.perform(get("/api/admin/store-product-center/selection").param("context","1:69901:1"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.pageSize").value(10)).andExpect(jsonPath("$.data.page.total").value(1));
    mvc.perform(get("/api/admin/store-product-center/selection").param("context","1:69901:1").param("pageSize","50"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.pageSize").value(50));
    var result=service.join("1:69901:1","real-selection-request-01");assertThat(result.successCount()).isEqualTo(1);assertThat(result.failureCount()).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_products WHERE store_id=69901 AND finished_product_id=69901 AND status='warehouse'",Long.class)).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_operation_logs WHERE store_id=69901 AND finished_product_id=69901 AND operation_type='SELECT'",Long.class)).isEqualTo(1);
    assertThat(service.join("1:69901:1","real-selection-request-01")).isEqualTo(result);
    mvc.perform(get("/api/admin/store-product-center/join-batches/"+result.id()).param("context","1:2:1")).andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE store_id=69901",Long.class)).isZero();
  }

  @ParameterizedTest
  @CsvSource({"FINISHED, single", "FINISHED, layered", "ACCESSORY, single", "ACCESSORY, layered"})
  void catalogRetainsDeletedSpecificationUntilOperationsConfirms(CatalogSpecChanges.Kind kind, String mode)
      throws Exception {
    boolean layered = "layered".equals(mode);
    long id = 71001L + (kind == CatalogSpecChanges.Kind.ACCESSORY ? 100 : 0) + (layered ? 10 : 0);
    long removedSku = id - 1;
    long pendingSku = id + 1;
    String name = "运营待删除规格-" + id;
    String context = "1:" + id + ":1";
    String base = "/api/admin/store-product-center";
    var transaction = new TransactionTemplate(transactions);

    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(?,?,1)", id, name);
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(?,1,?,'cityPartner',?,'enabled')",
        id, name, id);
    jdbc.update("INSERT INTO " + kind.products()
        + "(id,name,sku,total_stock,status,source_status,operations_deleted,spec_dimensions)"
        + " VALUES(?,?,?,11,'selling','selling',FALSE,?)", id, name, name,
        layered ? "[{\"key\":\"size\",\"name\":\"尺寸\",\"values\":[\"大\",\"小\"]}]" : "[]");
    String skuTable = kind.variants();
    jdbc.update("INSERT INTO " + skuTable + "(id," + kind.productKey()
        + ",variant_label,stock,cost_price,display_mode,sales_attributes,sku_order)"
        + " VALUES(?,?,'保留规格',5,17,?,?,1),(?,?,'同名规格',6,17,?,?,2)",
        id, id, mode, layered ? "{\"size\":\"大\"}" : "{}",
        removedSku, id, mode, layered ? "{\"size\":\"小\"}" : "{}");
    String priceInsert = "INSERT INTO " + kind.key + "_product_prices(" + kind.productKey()
        + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
        + " VALUES(?,?,?,?,?,1,17,?,'manual')";
    jdbc.update(priceInsert, id, id, "保留规格", id, name, 100);
    jdbc.update(priceInsert, id, removedSku, "同名规格", id, name, 225);

    var snapshot = JsonNodeFactory.instance.objectNode();
    var beforeSkus = snapshot.putArray("销售规格");
    beforeSkus.addObject().put("skuId", id).put("variantLabel", "保留规格").put("stock", 5);
    var variant = beforeSkus.addObject().put("skuId", removedSku)
        .put("variantLabel", "同名规格").put("displayMode", mode).put("stock", 6).put("costPrice", 17);
    if (layered) {
      variant.putObject("salesAttributes").put("size", "小");
      snapshot.putArray("规格维度").addObject().put("key", "size").put("name", "尺寸").putArray("values").add("大").add("小");
      snapshot.putObject("销售属性名称").put("size", "尺寸");
    }
    var tiers = snapshot.putArray("层级价格");
    tiers.addObject().put("skuId", removedSku).put("storeLevelId", id).put("price", 225);
    tiers.addObject().put("skuId", removedSku).put("storeLevelId", id + 1000).put("price", 999);
    transaction.executeWithoutResult(status -> {
      jdbc.update("INSERT INTO " + skuTable + "(id," + kind.productKey()
          + ",variant_label,stock,cost_price,display_mode,sales_attributes,sku_order)"
          + " VALUES(?,?,'同名规格',7,17,?,?,2)", pendingSku, id, mode, layered ? "{\"size\":\"小\"}" : "{}");
      specChanges.sourceSaved(kind, id, Set.of(pendingSku), Set.of(removedSku), true, true, false, snapshot, List.of());
      jdbc.update("UPDATE " + kind.products() + " SET total_stock=12,spec_dimensions=? WHERE id=?",
          layered ? "[{\"key\":\"size\",\"name\":\"尺寸\",\"values\":[\"大\"]}]" : "[]", id);
    });
    identity(id, StoreSelectionCatalog.FINISHED_PERMISSION, StoreSelectionCatalog.ACCESSORY_PERMISSION);

    var list = get(base + "/products").param("context", context).param("keyword", name);
    var detail = get(base + "/products/{type}/{id}", kind.key, id).param("context", context);
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records[0].priceMin").value(100))
        .andExpect(jsonPath("$.data.records[0].priceMax").value(225))
        .andExpect(jsonPath("$.data.records[0].canAdd").value(true));
    var beforeConfirmation = mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.totalStock").value(11))
        .andExpect(jsonPath("$.data.information.skus.length()").value(2))
        .andExpect(jsonPath("$.data.information.skus[0].skuId").value(id))
        .andExpect(jsonPath("$.data.information.skus[1].skuId").value(removedSku))
        .andExpect(jsonPath("$.data.information.skus[1].displayMode").value(mode))
        .andExpect(jsonPath("$.data.information.skus[1].partnerPrice").value(225))
        .andExpect(jsonPath("$.data.information.skus[1].stock").value(6))
        .andExpect(jsonPath("$.data.information.skus[1].supplierRemoved").doesNotExist())
        .andExpect(jsonPath("$.data.information.skus[1].operationsRemoved").doesNotExist())
        .andExpect(jsonPath("$.data.information.skus[1].costPrice").doesNotExist())
        .andExpect(jsonPath("$.data.information.skus[1].tiers").doesNotExist());
    if (layered) {
      beforeConfirmation.andExpect(jsonPath("$.data.information.skus[1].salesAttributes.size").value("小"))
          .andExpect(jsonPath("$.data.information.specDimensions[0].values[1]").value("小"));
    }
    assertThat((List<?>) catalog.detail(context, kind.key, id).information().get("skus")).hasSize(1);
    assertThat(service.add(context, kind.key, id)).isTrue();
    mvc.perform(get(base + "/selection").param("context", context).param("type", kind.key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.records[0].priceMax").value(225));

    transaction.executeWithoutResult(status -> {
      jdbc.update("UPDATE " + skuTable + " SET spec_deleted=FALSE,deleted_snapshot=NULL WHERE id=?", removedSku);
      specChanges.sourceSaved(kind, id, Set.of(removedSku), Set.of(), true, true, false, snapshot, List.of());
    });
    mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.skus.length()").value(2))
        .andExpect(jsonPath("$.data.information.skus[1].partnerPrice").value(225))
        .andExpect(jsonPath("$.data.information.skus[1].supplierRemoved").doesNotExist());
    assertThat((List<?>) catalog.detail(context, kind.key, id).information().get("skus")).hasSize(1);

    var secondRemoval = snapshot.deepCopy();
    ((com.fasterxml.jackson.databind.node.ObjectNode) secondRemoval.at("/销售规格/1")).put("stock", 9);
    transaction.executeWithoutResult(status ->
        specChanges.sourceSaved(kind, id, Set.of(), Set.of(removedSku), true, true, false, secondRemoval, List.of()));
    mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.totalStock").value(11))
        .andExpect(jsonPath("$.data.information.skus[1].skuId").value(removedSku))
        .andExpect(jsonPath("$.data.information.skus[1].stock").value(6));
    transaction.executeWithoutResult(status ->
        specChanges.finishOperations(kind, id, List.of(), List.of(removedSku)));
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records[0].priceMax").value(100));
    mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.totalStock").value(5))
        .andExpect(jsonPath("$.data.information.skus.length()").value(1))
        .andExpect(jsonPath("$.data.information.skus[0].skuId").value(id));
    mvc.perform(get(base + "/selection").param("context", context).param("type", kind.key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.records[0].priceMax").value(100));
  }

  @ParameterizedTest
  @EnumSource(CatalogSpecChanges.Kind.class)
  void catalogUsesOperationsTabAndPublishedSpecifications(CatalogSpecChanges.Kind kind) throws Exception {
    String type = kind.key;
    long id = kind == CatalogSpecChanges.Kind.FINISHED ? 69911L : 69912L;
    long pendingSku = id + 100;
    String context = "1:" + id + ":1";
    String name = "运营选品口径-" + type;
    String base = "/api/admin/store-product-center";
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(?,?,1)", id, name);
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(?,1,?,'cityPartner',?,'enabled')",
        id, name, id);
    long parentId = id + 100000;
    jdbc.update("INSERT INTO product_categories(id,name,scope,created_by_account_id) VALUES(?, ?, ?, 1)", parentId, name, type);
    jdbc.update("INSERT INTO product_categories(id,parent_id,name,scope,created_by_account_id) VALUES(?, ?, '末级', ?, 1)", id, parentId, type);
    jdbc.update("INSERT INTO " + kind.products() + "(id,name,sku,category_id,total_stock,status,source_status,operations_deleted)"
        + " VALUES(?,?,?,?,5,'selling','selling',FALSE)", id, name, name, id);
    jdbc.update("INSERT INTO " + kind.variants() + "(id," + kind.productKey() + ",variant_label,stock,cost_price)"
        + " VALUES(?,?,'已生效规格',5,17),(?,?,'供应链新增规格',0,17)", id, id, pendingSku, id);
    jdbc.update("INSERT INTO " + type + "_product_prices(" + kind.productKey()
        + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
        + " VALUES(?,?,'已生效规格',?,?,1,17,100,'manual'),(?,?,'供应链新增规格',?,?,1,17,200,'manual')",
        id, id, id, name, id, pendingSku, id, name);
    specChanges.sourceSaved(kind, id, Set.of(pendingSku), Set.of(), true, true, false,
        JsonNodeFactory.instance.objectNode(), List.of());
    identity(id, StoreSelectionCatalog.FINISHED_PERMISSION, StoreSelectionCatalog.ACCESSORY_PERMISSION);

    var list = get(base + "/products").param("context", context).param("keyword", name);
    var detail = get(base + "/products/{type}/{id}", type, id).param("context", context);
    mvc.perform(get(base + "/products").param("context", context)
        .param("categoryType", type).param("categoryId", Long.toString(parentId)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records[0].id").value(id))
        .andExpect(jsonPath("$.data.records[0].categoryId").doesNotHaveJsonPath());
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records[0].categoryId").doesNotHaveJsonPath())
        .andExpect(jsonPath("$.data.records[0].priceMax").value(100))
        .andExpect(jsonPath("$.data.records[0].canAdd").value(true));
    mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.product.categoryId").value(id))
        .andExpect(jsonPath("$.data.information.categoryName").value(name + " / 末级"))
        .andExpect(jsonPath("$.data.information.skus.length()").value(1))
        .andExpect(jsonPath("$.data.information.skus[0].skuId").value(id));

    new TransactionTemplate(transactions).executeWithoutResult(status ->
        specChanges.finishOperations(kind, id, List.of(pendingSku), List.of()));
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records[0].priceMax").value(200))
        .andExpect(jsonPath("$.data.records[0].canAdd").value(true));
    mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.skus.length()").value(2))
        .andExpect(jsonPath("$.data.information.skus[1].skuId").value(pendingSku));

    jdbc.update("UPDATE " + kind.products() + " SET source_status='warehouse' WHERE id=?", id);
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records[0].canAdd").value(true));
    mvc.perform(detail).andExpect(status().isOk());
    mvc.perform(post(base + "/selection").contentType("application/json")
        .content("""
            {"context":"%s","type":"%s","productId":%d}
            """.formatted(context, type, id))).andExpect(status().isOk());

    var basket = scopedBasketRow(base, context, type, id);
    assertThat(basket.has("categoryId")).isFalse();
    mvc.perform(get(base + "/selection/{id}/detail", basket.path("selectionId").asLong()).param("context", context))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.product.categoryId").value(id))
        .andExpect(jsonPath("$.data.information.categoryName").value(name + " / 末级"));

    jdbc.update("UPDATE " + kind.products() + " SET source_status='selling',total_stock=0 WHERE id=?", id);
    mvc.perform(list).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    mvc.perform(detail).andExpect(status().isBadRequest());
  }

  @ParameterizedTest
  @EnumSource(CatalogSpecChanges.Kind.class)
  void effectiveDetailKeepsSupplierOrderThroughRemovalsSameNameReplacementAndPriceSave(CatalogSpecChanges.Kind kind)
      throws Exception {
    long id = kind == CatalogSpecChanges.Kind.FINISHED ? 69800L : 69810L;
    String name = "规格顺序回归-" + kind.key;
    String context = "1:" + id + ":1";
    String base = "/api/admin/store-product-center";
    var dimensions = json.readTree("""
        [{"key":"color","name":"选项","values":["选项1","选项2"]},
         {"key":"size","name":"数值","values":["100.00","200.00"]}]
        """);
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(?,?,1)", id, name);
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(?,1,?,'cityPartner',?,'enabled')",
        id, name, id);
    jdbc.update("INSERT INTO " + kind.products()
        + "(id,name,sku,total_stock,status,source_status,operations_deleted,spec_dimensions)"
        + " VALUES(?,?,?,4,'selling','selling',FALSE,?)", id, name, name, dimensions.toString());
    String variantInsert = "INSERT INTO " + kind.variants() + "(id," + kind.productKey()
        + ",variant_label,stock,cost_price,display_mode,sales_attributes,sku_order) VALUES(?,?,?,1,1000,'layered',?,?)";
    String priceInsert = "INSERT INTO " + kind.key + "_product_prices(" + kind.productKey()
        + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
        + " VALUES(?,?,?,?,?,?,1000,?,'manual')";
    var before = json.createObjectNode();
    before.set("规格维度", dimensions);
    var rows = before.putArray("销售规格");
    var tiers = before.putArray("层级价格");
    var originalIds = List.of(id + 1, id + 2, id + 3, id + 4);
    var originalPrices = List.of(4000, 5000, 4000, 5000);
    var sourceOrders = List.of(1, 4, 2, 3);
    for (int index = 0; index < originalIds.size(); index++) {
      long sku = originalIds.get(index);
      String option = index < 2 ? "选项1" : "选项2";
      String number = index % 2 == 0 ? "100.00" : "200.00";
      String label = option + " / " + number;
      var attributes = json.createObjectNode().put("color", option).put("size", number);
      int price = originalPrices.get(index);
      jdbc.update(variantInsert, sku, id, label, attributes.toString(), sourceOrders.get(index));
      jdbc.update(priceInsert, id, sku, label, id, name, java.math.BigDecimal.valueOf(price, 3), price);
      rows.addObject().put("skuId", sku).put("variantLabel", label).put("stock", 1).put("costPrice", 1000)
          .put("displayMode", "layered").set("salesAttributes", attributes);
      tiers.addObject().put("skuId", sku).put("storeLevelId", id).put("price", price);
    }
    identity(id, StoreSelectionCatalog.FINISHED_PERMISSION, StoreSelectionCatalog.ACCESSORY_PERMISSION);
    var detail = get(base + "/products/{type}/{id}", kind.key, id).param("context", context);
    assertEffectiveRows(detail, originalIds, originalPrices);

    var transaction = new TransactionTemplate(transactions);
    long last = originalIds.getLast();
    transaction.executeWithoutResult(status -> {
      specChanges.sourceSaved(kind, id, Set.of(), Set.of(last), true, true, false, before, List.of());
      jdbc.update("UPDATE " + kind.products() + " SET total_stock=3 WHERE id=?", id);
    });
    assertEffectiveRows(detail, originalIds, originalPrices);
    transaction.executeWithoutResult(status -> specChanges.finishOperations(kind, id, List.of(), List.of(last)));
    assertEffectiveRows(detail, originalIds.subList(0, 3), originalPrices.subList(0, 3));

    long old = originalIds.get(2);
    long replacement = id + 5;
    transaction.executeWithoutResult(status -> {
      jdbc.update(variantInsert, replacement, id, "选项2 / 100.00", rows.get(2).path("salesAttributes").toString(), 5);
      jdbc.update(priceInsert, id, replacement, "选项2 / 100.00", id, name, 5, 5000);
      specChanges.sourceSaved(kind, id, Set.of(replacement), Set.of(old), true, true, false, before, List.of());
    });
    assertEffectiveRows(detail, originalIds.subList(0, 3), originalPrices.subList(0, 3));

    transaction.executeWithoutResult(status ->
        specChanges.finishOperations(kind, id, List.of(replacement), List.of(old)));
    var currentIds = List.of(originalIds.get(0), originalIds.get(1), replacement);
    assertEffectiveRows(detail, currentIds, List.of(4000, 5000, 5000));
    mvc.perform(get(base + "/products").param("context", context).param("keyword", name))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.records[0].priceMin").value(4000))
        .andExpect(jsonPath("$.data.records[0].priceMax").value(5000));

    savePricesOnly(kind, id, currentIds, List.of(4100, 5000, 5000));
    identity(id, StoreSelectionCatalog.FINISHED_PERMISSION, StoreSelectionCatalog.ACCESSORY_PERMISSION);
    assertEffectiveRows(detail, currentIds, List.of(4100, 5000, 5000));
  }

  private void assertEffectiveRows(RequestBuilder detail, List<Long> ids, List<Integer> prices) throws Exception {
    var result = mvc.perform(detail).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.totalStock").value(ids.size()))
        .andExpect(jsonPath("$.data.information.skus.length()").value(ids.size()))
        .andExpect(jsonPath("$.data.information.removedSpecs").doesNotExist());
    for (int index = 0; index < ids.size(); index++) {
      String row = "$.data.information.skus[" + index + "]";
      result.andExpect(jsonPath(row + ".skuId").value(ids.get(index)))
          .andExpect(jsonPath(row + ".partnerPrice").value(prices.get(index)))
          .andExpect(jsonPath(row + ".operationsRemoved").doesNotExist());
    }
  }

  private void savePricesOnly(CatalogSpecChanges.Kind kind, long id, List<Long> skuIds, List<Integer> prices)
      throws Exception {
    var operator = new CurrentIdentity(1L, 1L, 1L, 1L, "admin", null, null, "运营定价", "all",
        List.of("OPERATOR"), List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(operator, null, List.of()));
    long revision = jdbc.queryForObject("SELECT operations_spec_revision FROM " + kind.products() + " WHERE id=?",
        Long.class, id);
    var request = json.createObjectNode().put("expectedSpecRevision", revision);
    var guides = request.putArray("guidePrices");
    var tiers = request.putArray("markupPrices");
    var levels = pricingLevels.listOperationalPricingLevels();
    for (int index = 0; index < skuIds.size(); index++) {
      long skuId = skuIds.get(index);
      int price = prices.get(index);
      guides.addObject().put("skuId", skuId).put("costPrice", 1000)
          .put("priceCoefficient", java.math.BigDecimal.valueOf(price, 3)).put("price", price).put("priceSource", "manual");
      for (var level : levels) {
        int levelPrice = level.id() == id ? price : price + 1000;
        tiers.addObject().put("skuId", skuId).put("storeLevelId", level.id()).put("costPrice", 1000)
            .put("priceCoefficient", java.math.BigDecimal.valueOf(levelPrice, 3))
            .put("price", levelPrice).put("priceSource", "manual");
      }
    }
    if (kind == CatalogSpecChanges.Kind.FINISHED) {
      finishedProducts.updateOperationWithDetails(id, json.treeToValue(request, FinishedProduct.class), true);
    } else {
      accessoryProducts.updateOperationWithDetails(id, json.treeToValue(request, AccessoryProduct.class), true);
    }
  }


  @Test void basketReadsLiveOperationsStateMediaAndTierPriceAndJoinsEachItemIndependently() throws Exception {
    long storeId = 69761L;
    String context = "1:69761:1";
    String base = "/api/admin/store-product-center";
    String image = "10000000-0000-0000-0000-000000069761";
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(69761,'选品清单级别',1),(69762,'其他级别',2)");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(?,1,'清单测试店','cityPartner',?,'enabled')", storeId, storeId);
    jdbc.update("INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code,status)"
        + " VALUES(69761,?,'selection-basket-test','image','image/png','ADMIN','confirmed')", image);
    basketIdentity(1L, 1L, storeId, "admin", StoreSelectionCatalog.FINISHED_PERMISSION, StoreSelectionCatalog.ACCESSORY_PERMISSION);
    for (String type : List.of("finished","accessory")) {
      String key = type + "_product_id";
      for (long id = 69761; id <= 69764; id++) {
        jdbc.update("INSERT INTO " + type + "_products(id,name,sku,total_stock,status,source_status,operations_deleted,main_image_media_id)"
            + " VALUES(?,?,?,5,'selling','warehouse',FALSE,69761)", id, type + id, "selection-basket-" + type + id);
        jdbc.update("INSERT INTO " + type + "_product_variants(id," + key + ",variant_label,stock,cost_price)"
            + " VALUES(?,?,'白色',5,17)",id,id);
        jdbc.update("INSERT INTO " + type + "_product_prices(" + key + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
            + " VALUES(?,?,'白色',69761,'选品清单级别',1,17,2000,'manual'),(?,?,'白色',69762,'其他级别',1,17,8000,'manual')",id,id,id,id);
        assertThat(service.add(context,type,id)).isTrue();
      }
      // Unconfirmed additions and removed SKUs can still have tier prices in storage.
      jdbc.update("INSERT INTO " + type + "_product_variants(id," + key + ",variant_label,stock,cost_price,spec_deleted)"
          + " VALUES(69771,69761,'待运营确认',1,17,FALSE),(69772,69761,'已移除',1,17,TRUE)");
      jdbc.update("INSERT INTO " + type + "_product_prices(" + key + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
          + " VALUES(69761,69771,'待运营确认',69761,'选品清单级别',1,17,6600,'manual'),(69761,69772,'已移除',69761,'选品清单级别',1,17,7700,'manual')");
      jdbc.update("INSERT INTO catalog_spec_tasks(product_kind,product_id,store_id,sku_id,task_state,snapshot,handled)"
          + " VALUES(?,69761,0,69771,'pricing',NULL,FALSE),(?,69761,0,69772,'removed',?,FALSE)",type,type,
          "{\"variant\":{\"skuId\":69772,\"variantLabel\":\"已移除\",\"stock\":1},\"tiers\":[{\"storeLevelId\":69761,\"price\":7700}]}");
      for (int index = 0; index < 3; index++) {
        long id = 69761L + index;
        String state = List.of("warehouse","recycle","purged").get(index);
        jdbc.update("UPDATE " + type + "_products SET status=?, operations_deleted=? WHERE id=?",
            "purged".equals(state) ? "recycle" : state, "purged".equals(state), id);
        jdbc.update("UPDATE " + type + "_product_prices SET price=2200 WHERE " + key + "=? AND sku_id=? AND store_level_id=?", id, id, storeId);
        var record = scopedBasketRow(base,context,type,id);
        assertThat(record.path("operationsUnavailableState").asText()).isEqualTo(state);
        assertThat(record.path("name").asText()).isEqualTo(type + id);
        assertThat(record.path("imageUrl").asText()).isEqualTo("/api/open/media/" + image);
        assertThat(record.path("priceMin").decimalValue()).isEqualByComparingTo("2200");
        assertThat(record.path("priceMax").decimalValue()).isEqualByComparingTo("2200");
        assertThat(record.path("canAdd").asBoolean()).isFalse();
        assertThat(record.path("reasons").size()).isZero();
        mvc.perform(get(base + "/products/{type}/{id}", type, id).param("context",context)).andExpect(status().isBadRequest());
        mvc.perform(get(base + "/selection/{id}/detail", record.path("selectionId").asLong()).param("context",context))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.data.product.operationsUnavailableState").value(state))
            .andExpect(jsonPath("$.data.product.inSelection").value(true))
            .andExpect(jsonPath("$.data.product.canAdd").value(false))
            .andExpect(jsonPath("$.data.information.name").value(type + id))
            .andExpect(jsonPath("$.data.information.imageUrls[0]").value("/api/open/media/" + image))
            .andExpect(jsonPath("$.data.information.skus.length()").value(1))
            .andExpect(jsonPath("$.data.information.skus[0].partnerPrice").value(2200))
            .andExpect(jsonPath("$.data.information.skus[0].costPrice").doesNotExist())
            .andExpect(jsonPath("$.data.information.skus[0].guidePrice").doesNotExist());
      }
    }
    jdbc.update("UPDATE finished_products SET detail=? WHERE id=69761",
        "<p>保留说明</p><p><img src='media:69761'><img src='/api/open/media/" + image + "'></p>");
    long finishedSelection = scopedBasketRow(base,context,"finished",69761).path("selectionId").asLong();
    long accessorySelection = scopedBasketRow(base,context,"accessory",69761).path("selectionId").asLong();
    jdbc.update("UPDATE media_assets SET access_level='private' WHERE id=69761");
    assertThat(scopedBasketRow(base,context,"finished",69761).path("imageUrl").isNull()).isTrue();
    var privateMedia = mvc.perform(get(base + "/selection/{id}/detail", finishedSelection).param("context",context))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.imageUrls").isEmpty())
        .andExpect(jsonPath("$.data.information.skus[0].partnerPrice").value(2200))
        .andReturn().getResponse();
    assertThat(json.readTree(privateMedia.getContentAsByteArray()).at("/data/information/detail").asText())
        .contains("保留说明").doesNotContain(image, "media:69761");
    jdbc.update("UPDATE media_assets SET access_level='public',status='deleted' WHERE id=69761");
    assertThat(scopedBasketRow(base,context,"accessory",69761).path("imageUrl").isNull()).isTrue();
    mvc.perform(get(base + "/selection/{id}/detail", accessorySelection).param("context",context))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.information.imageUrls").isEmpty())
        .andExpect(jsonPath("$.data.information.skus[0].partnerPrice").value(2200));
    jdbc.update("UPDATE media_assets SET status='confirmed' WHERE id=69761");
    var joined = service.join(context,"basket-operations-states-1");
    assertThat(joined.successCount()).isEqualTo(2);
    assertThat(joined.failureCount()).isEqualTo(6);
    assertThat(joined.failures()).extracting(StoreSelectionService.Failure::code).containsOnly("SOURCE_UNAVAILABLE");
    assertThat(joined.failures()).extracting(StoreSelectionService.Failure::reason).containsOnly(
        "该商品已被运营放入仓库，无法加入门店。","该商品已被运营放入回收站，无法加入门店。","该商品已被运营彻底删除，无法加入门店。");
    for (String type : List.of("finished","accessory")) {
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_" + type + "_products WHERE store_id=? AND status='warehouse'",Long.class,storeId)).isEqualTo(1);
      jdbc.update("UPDATE " + type + "_products SET status='selling',operations_deleted=FALSE WHERE id BETWEEN 69761 AND 69763");
      var restored = scopedBasketRow(base,context,type,69761);
      assertThat(restored.path("operationsUnavailableState").isNull()).isTrue();
      assertThat(restored.path("canAdd").asBoolean()).isTrue();
    }
    assertThat(service.join(context,"basket-operations-states-2").successCount()).isEqualTo(6);
    jdbc.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id) VALUES(1,?,1,'finished',69799)",storeId);
    var missing = scopedBasketRow(base,context,"finished",69799);
    assertThat(missing.path("operationsUnavailableState").isNull()).isTrue();
    assertThat(missing.path("name").asText()).isEqualTo("商品当前不可用");
    assertThat(missing.path("priceMin").isNull()).isTrue();
    assertThat(missing.path("imageUrl").isNull()).isTrue();
    mvc.perform(get(base + "/selection/{id}/detail", missing.path("selectionId").asLong()).param("context",context))
        .andExpect(status().isBadRequest())
        .andExpect(header().string("X-Zdm-Operation-Blocked", "true"))
        .andExpect(jsonPath("$.message").value("该商品已删除，无法查看详情"));
  }

  @Test void basketDetailsRequireTheCurrentAccountStoreTenantAndASelectionPermission() throws Exception {
    long selectionId = 69781L;
    String ownContext = "1:69781:1";
    String detailUrl = "/api/admin/store-product-center/selection/{id}/detail";
    jdbc.update("INSERT INTO accounts(id,phone,display_name) VALUES(69783,'13869069783','其他租户测试')");
    jdbc.update("INSERT INTO tenants(id,account_id,business_types) VALUES(69783,69783,'cityPartner')");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type) VALUES"
        + "(69781,1,'清单详情测试店','cityPartner'),(69782,1,'其他门店测试','cityPartner'),"
        + "(69783,69783,'其他租户门店测试','cityPartner')");
    jdbc.update("INSERT INTO finished_products(id,name,sku,total_stock,status,source_status,operations_deleted)"
        + " VALUES(69781,'清单私有读权限测试商品','basket-read-scope',1,'warehouse','selling',FALSE)");
    jdbc.update("INSERT INTO store_selection_items(id,tenant_id,store_id,account_id,product_type,product_id)"
        + " VALUES(?,1,69781,1,'finished',69781)", selectionId);
    basketIdentity(1L, 1L, 69781L, "admin", StoreSelectionCatalog.FINISHED_PERMISSION);
    mvc.perform(get(detailUrl, selectionId).param("context",ownContext))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.information.name").value("清单私有读权限测试商品"));
    mvc.perform(get(detailUrl, selectionId).param("context","1:69782:1")).andExpect(status().isForbidden());
    for (long[] identity : List.of(new long[]{2,1,69781}, new long[]{1,1,69782}, new long[]{69783,69783,69783})) {
      basketIdentity(identity[0], identity[1], identity[2], "admin", StoreSelectionCatalog.FINISHED_PERMISSION);
      String context = identity[1] + ":" + identity[2] + ":" + identity[0];
      mvc.perform(get(detailUrl, selectionId).param("context",context))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.message").value("清单记录不存在或无权操作"))
          .andExpect(header().doesNotExist("X-Zdm-Operation-Blocked"));
    }
    basketIdentity(1L, 1L, 69781L, "supply-chain", StoreSelectionCatalog.FINISHED_PERMISSION);
    mvc.perform(get(detailUrl, selectionId).param("context",ownContext)).andExpect(status().isForbidden());
    basketIdentity(1L, 1L, 69781L, "admin");
    mvc.perform(get(detailUrl, selectionId).param("context",ownContext)).andExpect(status().isForbidden());
    basketIdentity(1L, 1L, 69781L, "admin", StoreSelectionCatalog.FINISHED_PERMISSION);
    service.remove(ownContext, selectionId);
    mvc.perform(get(detailUrl, selectionId).param("context",ownContext))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("清单记录不存在或无权操作"));
  }

  private void basketIdentity(long account, long tenant, long store, String client, String... permissions) {
    var identity = new CurrentIdentity(1L, account, account, null, client, tenant, store, "选品员工", "self",
        List.of("STORE_ADMIN"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity,null,List.of()));
  }

  private com.fasterxml.jackson.databind.JsonNode scopedBasketRow(String base, String context, String type, long id) throws Exception {
    var response = mvc.perform(get(base + "/selection").param("context",context).param("type",type))
        .andExpect(status().isOk()).andReturn().getResponse();
    var records = new com.fasterxml.jackson.databind.ObjectMapper().readTree(response.getContentAsByteArray()).at("/data/page/records");
    for (var row : records) { if (row.path("id").asLong() == id) return row; }
    throw new AssertionError("清单缺少商品 " + id);
  }
}

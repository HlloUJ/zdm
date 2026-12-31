package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.zdm.platform.support.SpringContainerTestSupport;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.security.CurrentIdentity;
import java.math.BigDecimal;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class AccessoryProductPermissionApiTest extends SpringContainerTestSupport {
  private static final String PREFIX = "admin.accessory-management.";
  @Container
  private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("accessory_permission_test").withUsername("test").withPassword("test");
  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
    registry.add("zdm.media.storage-path", () -> System.getProperty("java.io.tmpdir") + "/accessory-permission-test");
  }
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ObjectMapper json;
  @Autowired private com.zdm.platform.media.MediaHistoryService mediaHistory;
  @Autowired private org.mybatis.spring.SqlSessionTemplate sqlSession;
  @Autowired private AccessoryProductService products;

  private void identity(String scope, String... actions) { identityFor("admin",scope,actions); }
  private void identityFor(String client,String scope,String... actions) {
    var user = new CurrentIdentity(1L, 1L, 1L, 1L, client, null, null, "权限测试", scope,
        List.of("OPERATOR"), java.util.Arrays.stream(actions).map(action -> client+".accessory-management." + action).toList());
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
  }
  @AfterEach void clear() { SecurityContextHolder.clearContext(); }

  @Test void listQueriesDoNotGrowWithProductCount() {
    identity("all", "selling.view");
    jdbc.update("INSERT INTO accessory_products (id,name,status,source_status,total_stock,created_by_account_id) VALUES (99001,'商品一','warehouse','selling',3,1)");
    long beforeSingle = selectCount();
    assertThat(products.listWithDetails()).extracting(AccessoryProduct::getId).contains(99001L);
    long singleQueries = selectCount() - beforeSingle;

    jdbc.update("INSERT INTO accessory_products (id,name,status,source_status,total_stock,created_by_account_id) VALUES "
        + "(99002,'商品二','warehouse','selling',3,1),(99003,'商品三','warehouse','selling',3,1)");
    sqlSession.clearCache();
    long beforeThree = selectCount();
    assertThat(products.listWithDetails()).extracting(AccessoryProduct::getId).contains(99001L, 99002L, 99003L);
    long threeQueries = selectCount() - beforeThree;
    System.out.printf("accessory list SELECT count: one=%d, three=%d%n", singleQueries, threeQueries);
    assertThat(threeQueries).withFailMessage("list SELECT count: one=%d, three=%d", singleQueries, threeQueries)
        .isLessThanOrEqualTo(singleQueries + 2);

    sqlSession.clearCache();
    long beforeLegacy = selectCount();
    long legacyStart = System.nanoTime();
    List<AccessoryProduct> legacy = products.lambdaQuery()
        .eq(AccessoryProduct::getOperationsDeleted, false)
        .orderByDesc(AccessoryProduct::getCreatedAt)
        .orderByDesc(AccessoryProduct::getId)
        .list().stream().map(products::withDetails).toList();
    long legacyNanos = System.nanoTime() - legacyStart;
    long legacyQueries = selectCount() - beforeLegacy;

    sqlSession.clearCache();
    long beforeBatch = selectCount();
    long batchStart = System.nanoTime();
    List<AccessoryProduct> batch = products.listWithDetails();
    long batchNanos = System.nanoTime() - batchStart;
    long batchQueries = selectCount() - beforeBatch;
    System.out.printf("accessory list 3-product baseline: %d SELECT, %.2f ms; batch: %d SELECT, %.2f ms%n",
        legacyQueries, legacyNanos / 1_000_000.0, batchQueries, batchNanos / 1_000_000.0);
    JsonNode batchJson = json.valueToTree(batch);
    JsonNode legacyJson = json.valueToTree(legacy);
    assertThat(batchJson).isEqualTo(legacyJson);
    assertThat(batchQueries).isLessThan(legacyQueries);
  }

  private long selectCount() {
    return jdbc.queryForObject("SHOW SESSION STATUS LIKE 'Com_select'", (row, index) -> row.getLong("Value"));
  }

  @Test void tabViewLoadsOptionsWithoutGrantingBaseDataManagement() throws Exception {
    jdbc.update("INSERT INTO product_categories (id,name,scope,created_by_account_id) VALUES (99001,'本人分类','accessory',1),(99002,'他人分类','accessory',2),(99003,'配件分类','finished',1)");
    jdbc.update("INSERT INTO product_attributes (id,name,scope,value_type,created_by_account_id) VALUES (99001,'本人属性','accessory','text',1),(99002,'他人属性','accessory','text',2)");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id,contact_phone,created_by_account_id) VALUES (99001,'本人供应商','platform',0,'13900000000',1),(99002,'他人供应商','platform',0,'13800000000',2)");
    jdbc.update("INSERT INTO stores (id,tenant_id,name,type) VALUES (99003,1,'选项隔离门店','partner')");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id,tenant_id,store_id,created_by_account_id) VALUES (99003,'门店供应商','store',99003,1,99003,1)");
    identity("self", "warehouse.view");
    JsonNode options = data(mvc.perform(get("/api/admin/accessory-products/form-options")));
    assertThat(options.path("categories").toString()).contains("本人分类").doesNotContain("他人分类", "配件分类");
    assertThat(options.path("attributes").toString()).contains("本人属性").doesNotContain("他人属性");
    assertThat(options.has("suppliers")).isFalse();
    assertThat(options.toString()).doesNotContain("本人供应商", "他人供应商", "门店供应商", "contactPhone", "13900000000");
    for (String endpoint : List.of("accessory-products/attribute-template-options", "accessory-products/price-level-options")) {
      mvc.perform(get("/api/admin/" + endpoint)).andExpect(status().isOk());
    }
    for (String endpoint : List.of("accessory-markup-configurations/options", "accessory-guide-price-setting")) {
      mvc.perform(get("/api/admin/" + endpoint)).andExpect(status().isForbidden());
    }
    for (String endpoint : List.of("product-categories", "product-attributes", "suppliers", "accessory-markup-configurations")) {
      mvc.perform(get("/api/admin/" + endpoint)).andExpect(status().isForbidden());
    }
    identity("all", "warehouse.view");
    JsonNode all = data(mvc.perform(get("/api/admin/accessory-products/form-options")));
    assertThat(all.path("categories").toString()).contains("他人分类").doesNotContain("配件分类");
    assertThat(all.has("suppliers")).isFalse();
    assertThat(all.toString()).doesNotContain("本人供应商", "他人供应商", "门店供应商", "contactPhone", "13900000000");
    identity("all");
    mvc.perform(get("/api/admin/accessory-products/form-options")).andExpect(status().isForbidden());
  }

  @Test void listOnlyReturnsAuthorizedStatusTabs() throws Exception {
    jdbc.update("INSERT INTO accessory_products (id,name,status,created_by_account_id,total_stock) VALUES (99001,'仓库商品','warehouse',1,2),(99002,'出售商品','selling',1,2),(99003,'他人出售商品','selling',2,2)");
    jdbc.update("UPDATE accessory_products SET source_status=status WHERE id BETWEEN 99001 AND 99003");
    identity("self", "selling.view");
    mvc.perform(get("/api/admin/accessory-products")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.length()").value(1)).andExpect(jsonPath("$.data[0].id").value(99002));
    identity("all", "operation-log.view");
    mvc.perform(get("/api/admin/accessory-products")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
    identity("all", "warehouse.view", "selling.view");
    mvc.perform(get("/api/admin/accessory-products")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2))
        .andExpect(jsonPath("$.data[*].id", org.hamcrest.Matchers.containsInAnyOrder(99002,99003)));
    identity("all", "warehouse.view", "sold-out.view", "all.view");
    mvc.perform(get("/api/admin/accessory-products")).andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(0));
  }

  @Test void scopedUpdatesPersistOnlyAllowedFieldsAndKeepAccurateLogs() throws Exception {
    jdbc.update("INSERT INTO product_categories (id,name,scope,created_by_account_id) VALUES (99001,'测试分类','accessory',1)");
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99550,'运营测试级别',1,'enabled')");
    jdbc.update("INSERT INTO accessory_markup_configurations (id,name,store_level_id,price_coefficient,status,legacy_seeded,sort_order) VALUES (99550,'运营测试级别',99550,1.5,'enabled',false,1)");
    jdbc.update("INSERT INTO accessory_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    identityFor("supply-chain","all", "warehouse.view", "publish", "warehouse.shelf");
    long image = upload("image/png", "test.png");
    long video = upload("video/webm", "test.webm");
    ObjectNode payload = (ObjectNode) json.readTree("""
        {"name":"原始商品","categoryId":99001,"detail":"<p>原始详情</p>",
         "sku":"permission-test","status":"warehouse","attributes":[],"markupPrices":[],
         "variants":[{"variantLabel":"单规格","displayMode":"single","stock":5,"costPrice":10}]}
        """);
    payload.put("mainImageMediaId", image).put("videoMediaId", video);
    payload.put("detail", "<p>原始详情</p><img src=\"media:" + image + "\"><video src=\"media:" + video + "\" controls></video>");
    JsonNode created = data(mvc.perform(post("/api/admin/accessory-products").contentType("application/json").content(json.writeValueAsBytes(com.zdm.platform.support.ProductAttributeVersionFixtures.bind(jdbc,json,payload)))));
    long id = created.path("id").asLong();
    receive(created, 5);
    pricePending(created, 10);
    JsonNode singleDetails = json.valueToTree(products.withDetails(products.getById(id)));
    JsonNode listDetails = json.valueToTree(products.listWithDetails().stream()
        .filter(product -> product.getId().equals(id)).findFirst().orElseThrow());
    assertThat(listDetails).isEqualTo(singleDetails);
    for (JsonNode record : List.of(created, singleDetails, listDetails)) {
      assertThat(record.has("supplierId")).isFalse();
      assertThat(record.has("supplierName")).isFalse();
    }
    String storedDetail = jdbc.queryForObject("SELECT detail FROM accessory_products WHERE id=?", String.class, id);
    assertThat(storedDetail).contains("media:" + image, "media:" + video).doesNotContain("/api/open/media/");
    var mediaReferences = jdbc.queryForList("SELECT field_key,media_id FROM media_references WHERE business_domain='ACCESSORY_PRODUCT' AND business_id=? ORDER BY field_key", id);
    assertThat(operationRecord(id)).isNull();
    fullIdentity("supply-chain");
    ObjectNode request = (ObjectNode) data(mvc.perform(get("/api/admin/accessory-products/pricing/{id}", id)));
    request.put("name", "夹带名称").put("detail", "<p>夹带详情</p>").put("totalStock", 999);
    ((ObjectNode) request.path("variants").get(0)).put("stock", 999);
    ((ObjectNode) request.path("guidePrices").get(0)).put("priceCoefficient", 3).put("price", 30).put("priceSource", "manual");
    identity("all", "warehouse.view", "warehouse.edit");
    mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(request)))
        .andExpect(status().isForbidden());
    fullIdentity("supply-chain");
    request.put("expectedSpecRevision", created.path("specRevision").asLong());
    JsonNode priced = data(mvc.perform(put("/api/admin/accessory-products/pricing/{id}", id).contentType("application/json").content(json.writeValueAsBytes(request))));
    assertThat(priced.path("name").asText()).isEqualTo("原始商品");
    assertThat(priced.path("totalStock").asInt()).isEqualTo(5);
    assertThat(priced.path("guidePrices").get(0).path("price").asInt()).isEqualTo(30);
    assertThat(priced.path("guidePrices").get(0).path("priceSource").asText()).isEqualTo("manual");
    assertThat(jdbc.queryForObject("SELECT detail FROM accessory_products WHERE id=?", String.class, id)).isEqualTo(storedDetail);
    String priceLog = jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1", String.class, id);
    assertThat(priceLog).contains("指导价").doesNotContain("夹带名称");
    identity("all","warehouse.view","warehouse.edit");
    request.put("status", "selling");
    mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(request))).andExpect(status().isForbidden());
    identityFor("supply-chain","all", "warehouse.view", "warehouse.shelf");
    ((ObjectNode) request.path("guidePrices").get(0)).put("price", 999);
    JsonNode shelved = data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(request))));
    assertThat(shelved.path("effectiveStatus").asText()).isEqualTo("selling");
    assertThat(shelved.path("name").asText()).isEqualTo("原始商品");
    assertThat(shelved.path("guidePrices").isEmpty()).isTrue();
    assertThat(jdbc.queryForObject("SELECT price FROM accessory_product_guide_prices WHERE accessory_product_id=?",BigDecimal.class,id)).isEqualByComparingTo("30");
    var stateLog = jdbc.queryForMap("SELECT before_status,after_status,change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1",id);
    assertThat(stateLog.get("before_status")).isEqualTo("warehouse");
    assertThat(stateLog.get("after_status")).isEqualTo("selling");
    assertThat(stateLog.get("change_details").toString()).doesNotContain("宝贝详情");
    assertThat(jdbc.queryForObject("SELECT detail FROM accessory_products WHERE id=?", String.class, id)).isEqualTo(storedDetail);
    identity("all", "warehouse.view", "warehouse.shelf", "selling.view", "selling.off-shelf", "off-shelf.view", "off-shelf.restore");
    String previousStatus = "selling";
    for (String target : List.of("offShelf", "selling")) {
      if ("selling".equals(target)) fullIdentity("supply-chain");
      request.put("status", "offShelf".equals(target) ? "warehouse" : target).put("operation", "offShelf".equals(target) ? "offShelf" : null).put("offShelfReason", "库存异常").put("offShelfDetail", "核对库存");
      JsonNode updated = data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(request))));
      assertThat(updated.path("effectiveStatus").asText()).isEqualTo("offShelf".equals(target) ? "warehouse" : target);
      assertThat(updated.path("detail").asText()).contains("/api/open/media/").doesNotContain("media:");
      assertThat(jdbc.queryForObject("SELECT detail FROM accessory_products WHERE id=?", String.class, id)).isEqualTo(storedDetail);
      assertThat(jdbc.queryForList("SELECT field_key,media_id FROM media_references WHERE business_domain='ACCESSORY_PRODUCT' AND business_id=? ORDER BY field_key", id)).isEqualTo(mediaReferences);
      JsonNode statusLog = json.readTree(jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1", String.class, id));
      var latest = jdbc.queryForMap("SELECT before_status,after_status,operator_client_code FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1",id);
      assertThat(latest.get("before_status")).isEqualTo(previousStatus);
      assertThat(latest.get("after_status")).isEqualTo("offShelf".equals(target) ? "warehouse" : target);
      assertThat(latest.get("operator_client_code")).isEqualTo("offShelf".equals(target) ? "admin" : "supply-chain");
      assertThat(statusLog.has("宝贝详情")).isFalse();
      previousStatus = "offShelf".equals(target) ? "warehouse" : target;
    }
    identity("all", "sold-out.view", "sold-out.price");
    mvc.perform(multipart("/api/admin/accessory-products/media").file(new MockMultipartFile("file", "test.png", "image/png", new byte[]{1})))
        .andExpect(status().isForbidden());
  }

  @Test void attributeEditPersistsOnlyDifferencesAndNoOpDoesNotAddLog() throws Exception {
    jdbc.update("INSERT INTO product_attributes (id,name,scope,value_type,created_by_account_id) VALUES (99021,'材质','accessory','text',1),(99022,'颜色','accessory','text',1),(99023,'尺寸','accessory','text',1),(99024,'纹理','accessory','text',1)");
    ObjectNode product = sourceFixture("平台发布", "warehouse", true, false, List.of(99021L,99022L,99023L,99024L));
    long id = product.path("id").asLong();
    product.set("attributes", json.readTree("""
        [{"attributeId":99021,"attributeName":"材质","value":"石材"},
         {"attributeId":99022,"attributeName":"颜色","value":"白"},
         {"attributeId":99023,"attributeName":"尺寸","value":"大"}]
        """));
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(product))));
    product = sourceRecord(id);
    product.set("attributes", json.readTree("""
        [{"attributeId":99022,"attributeName":"颜色","value":"黑"},
         {"attributeId":99021,"attributeName":"材质","value":"石材"},
         {"attributeId":99024,"attributeName":"纹理","value":"直纹"}]
        """));
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(product))));
    String stored = jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1", String.class, id);
    JsonNode change = json.readTree(stored).path("商品属性");
    assertThat(change.path("before").size()).isEqualTo(2);
    assertThat(change.path("after").size()).isEqualTo(2);
    assertThat(change.path("changeTypes").path("99022").asText()).isEqualTo("MODIFY");
    assertThat(change.path("changeTypes").path("99023").asText()).isEqualTo("REMOVE");
    assertThat(change.path("changeTypes").path("99024").asText()).isEqualTo("ADD");
    assertThat(stored).doesNotContain("材质");
    Long count = jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=?", Long.class, id);
    product = sourceRecord(id);
    var reversed = json.createArrayNode();
    for (int index = product.path("attributes").size() - 1; index >= 0; index--) {
      reversed.add(product.path("attributes").get(index));
    }
    product.set("attributes", reversed);
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(product))));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=?", Long.class, id)).isEqualTo(count);
  }

  @Test void operationsDetailChecksStatusPermissionsScopeAndClientWithoutWritingLogs() throws Exception {
    ObjectNode created = sourceFixture("平台发布", "selling");
    long id = created.path("id").asLong();
    Long count = jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=?", Long.class, id);
    String[][] states = {{"warehouse", "warehouse"}, {"selling", "selling"}, {"soldOut", "sold-out"}};
    for (String[] state : states) {
      jdbc.update("UPDATE accessory_products SET source_status=? WHERE id=?", state[0], id);
      sqlSession.clearCache();
      identity("all", state[1] + ".view");
      mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isForbidden());
      identity("all",state[1]+".detail",state[1]+".view");
      if (!"selling".equals(state[0])) {
        mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isForbidden());
        fullIdentity("admin");
        mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isForbidden());
        continue;
      }
      JsonNode detail = data(mvc.perform(get("/api/admin/accessory-products/{id}", id)));
      assertThat(detail.path("id").asLong()).isEqualTo(id);
      assertThat(detail.path("variants").size()).isEqualTo(1);
      assertThat(detail.path("detail").asText()).contains("待核对商品资料");
      identity("all", "warehouse.view", "selling.detail");
      mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isForbidden());
    }
    jdbc.update("UPDATE accessory_products SET status='warehouse', source_status='selling' WHERE id=?", id);
    sqlSession.clearCache();
    identity("self", "selling.view", "selling.detail");
    mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.sourceUnavailable").value(false));
    jdbc.update("UPDATE accessory_products SET source_status='purged' WHERE id=?", id);
    sqlSession.clearCache();
    mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isBadRequest());
    jdbc.update("UPDATE accessory_products SET source_status='selling',created_by_account_id=2 WHERE id=?", id);
    sqlSession.clearCache();
    mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isBadRequest());
    for (String client : List.of("supply-chain", "store", "supplier")) {
      fullIdentity(client);
      mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isForbidden());
    }
    identity("all", "selling.view", "selling.detail");
    jdbc.update("UPDATE accessory_products SET operations_deleted=1 WHERE id=?", id);
    sqlSession.clearCache();
    mvc.perform(get("/api/admin/accessory-products/{id}", id)).andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=?", Long.class, id)).isEqualTo(count);
  }


  private long upload(String type, String name) throws Exception {
    return data(mvc.perform(multipart("/api/admin/accessory-products/media")
        .file(new MockMultipartFile("file", name, type, "fixture-content".getBytes(java.nio.charset.StandardCharsets.UTF_8)))))
        .path("id").asLong();
  }
  private void fullIdentity(String client) {
    var user=new CurrentIdentity(1L,1L,1L,1L,client,null,null,"跨端测试","all",List.of("OPERATOR"),List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user,null,List.of()));
  }
  @Test void skuIdentitySurvivesEditsAndRejectsForeignOrDuplicateIds() throws Exception {
    ObjectNode product = sourceFixture("平台发布", "selling");
    product.put("status", "selling");
    long productId = product.path("id").asLong();
    long skuId = product.path("variants").get(0).path("id").asLong();
    assertThat(product.path("guidePrices").size()).isZero();
    assertThat(operationRecord(productId).path("guidePrices").get(0).path("skuId").asLong()).isEqualTo(skuId);
    ((ObjectNode) product.path("variants").get(0)).put("variantLabel", "修改后的规格").put("stock", 7);
    fullIdentity("supply-chain");
    mvc.perform(put("/api/admin/accessory-products/{id}", productId).contentType("application/json")
        .content(json.writeValueAsBytes(product))).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value(CatalogSpecChanges.LOCKED));
    ObjectNode published = (ObjectNode) product.path("variants").get(0);
    published.put("variantLabel", "单规格").put("costPrice", 11);
    ObjectNode updated = (ObjectNode)data(mvc.perform(put("/api/admin/accessory-products/{id}/edit", productId)
        .contentType("application/json").content(json.writeValueAsBytes(product))));
    assertThat(updated.path("variants").get(0).path("stock").asInt()).isEqualTo(5);
    // Ignored stock and cost fields no longer advance the SKU revision. Exercise a truly stale edit.
    product.put("expectedSpecRevision", updated.path("specRevision").asLong() + 1);
    assertThat(updated.path("variants").get(0).path("costPrice").decimalValue()).isEqualByComparingTo("10");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND sku_id=?",
        Long.class, "accessory", productId, skuId)).isZero();
    mvc.perform(put("/api/admin/accessory-products/{id}/edit", productId).contentType("application/json")
        .content(json.writeValueAsBytes(product))).andExpect(status().isBadRequest());
    assertThat(updated.path("variants").get(0).path("id").asLong()).isEqualTo(skuId);
    assertThat(updated.path("guidePrices").size()).isZero();
    assertThat(operationRecord(productId).path("guidePrices").get(0).path("skuId").asLong()).isEqualTo(skuId);
    assertThat(operationRecord(productId).path("guidePrices").get(0).path("variantLabel").asText()).isEqualTo("单规格");
    updated.put("expectedSpecRevision", updated.path("specRevision").asLong());
    // New rows receive fresh IDs without replacing existing rows.
    ObjectNode added = updated.withArray("variants").addObject();
    added.put("variantLabel", "新增规格").put("displayMode", "single").put("stock", 2).put("costPrice", 20);
    updated.put("status", "selling");
    fullIdentity("supply-chain");
    updated = (ObjectNode)data(mvc.perform(put("/api/admin/accessory-products/{id}", productId)
        .contentType("application/json").content(json.writeValueAsBytes(updated))));
    long newSkuId = updated.path("variants").get(1).path("id").asLong();
    assertThat(newSkuId).isNotEqualTo(skuId).isPositive();
    assertThat(updated.at("/variants/1").hasNonNull("costPrice")).isFalse();
    pricePending(updated, 20);
    assertThat(updated.path("guidePrices").size()).isZero();
    assertThat(operationRecord(productId).path("guidePrices").size()).isEqualTo(2);
    assertThat(updated.path("variants").get(0).path("id").asLong()).isEqualTo(skuId);
    updated.put("status", "selling");
    updated.put("expectedSpecRevision",updated.path("specRevision").asLong());
    ObjectNode invalid = updated.deepCopy();
    ((ObjectNode)invalid.path("variants").get(1)).put("id", skuId);
    fullIdentity("supply-chain");
    mvc.perform(put("/api/admin/accessory-products/{id}", productId).contentType("application/json")
        .content(json.writeValueAsBytes(invalid))).andExpect(status().isBadRequest());
    jdbc.update("INSERT INTO accessory_products (id,name) VALUES (99199,'其他商品')");
    jdbc.update("INSERT INTO accessory_product_variants (id,accessory_product_id,variant_label,stock,cost_price) VALUES (99199,99199,'其他 SKU',1,20)");
    ((ObjectNode)invalid.path("variants").get(1)).put("id", 99199);
    fullIdentity("supply-chain");
    mvc.perform(put("/api/admin/accessory-products/{id}", productId).contentType("application/json")
        .content(json.writeValueAsBytes(invalid))).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT accessory_product_id FROM accessory_product_variants WHERE id=99199",Long.class)).isEqualTo(99199);
    // A deleted SKU remains stored and leaves the active variants and pricing data.
    updated.withArray("variants").remove(1);
    fullIdentity("supply-chain");
    ObjectNode removed = (ObjectNode)data(mvc.perform(put("/api/admin/accessory-products/{id}", productId)
        .contentType("application/json").content(json.writeValueAsBytes(updated))));
    assertThat(removed.path("variants").size()).isEqualTo(1);
    assertThat(removed.path("variants").get(0).path("id").asLong()).isEqualTo(skuId);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_guide_prices WHERE sku_id=?",Long.class,newSkuId)).isZero();
    assertThat(jdbc.queryForObject("SELECT spec_deleted FROM accessory_product_variants WHERE id=?", Boolean.class, newSkuId)).isTrue();
    assertThat(removed.path("totalStock").asInt()).isEqualTo(5);
    JsonNode historical = sourceRecord(productId).path("specChanges").get(0);
    assertThat(historical.path("skuId").asLong()).isEqualTo(newSkuId);
    assertThat(historical.path("snapshot").path("variant").path("variantLabel").asText()).isEqualTo("新增规格");
    assertThat(historical.path("snapshot").path("guide").isMissingNode()).isTrue();
    fullIdentity("admin");
    ((ObjectNode)removed.withArray("guidePrices").addObject()).put("skuId",99199);
    removed.put("status", "warehouse");
    mvc.perform(put("/api/admin/accessory-products/{id}", productId).contentType("application/json")
        .content(json.writeValueAsBytes(removed))).andExpect(status().isBadRequest());
  }

  @Test void sourceOpensPricedSkusAndRejectsRemovedSkuInPricing() throws Exception {
    var source = sourceFixture("平台发布","selling");
    long id = source.path("id").asLong();
    long original = source.path("variants").get(0).path("id").asLong();
    jdbc.update("INSERT INTO store_levels (id,name,sort_order,status) VALUES (99550,'新规格测试层级',1,'enabled')");
    jdbc.update("INSERT INTO accessory_markup_configurations (id,name,store_level_id,price_coefficient,status,legacy_seeded,sort_order) VALUES (99550,'新规格测试层级',99550,1.5,'enabled',false,1)");
    jdbc.update("UPDATE accessory_product_guide_prices SET price=37,price_coefficient=3.7,price_source='manual' WHERE sku_id=?",original);
    for (String label : List.of("1.8米","2米")) {
      source.withArray("variants").addObject().put("variantLabel",label).put("displayMode","single").put("stock",2).put("costPrice",20);
    }
    source.put("status","selling");
    var supplied = (ObjectNode)data(mvc.perform(put("/api/admin/accessory-products/{id}",id)
        .contentType("application/json").content(json.writeValueAsBytes(source))));
    long first = supplied.path("variants").get(1).path("id").asLong();
    long second = supplied.path("variants").get(2).path("id").asLong();
    assertThat(supplied.at("/variants/1").hasNonNull("costPrice")).isFalse();
    assertThat(supplied.at("/variants/2").hasNonNull("costPrice")).isFalse();
    pricePending(supplied, 20);
    var priced = operationRecord(id);
    assertThat(priced.path("variants").size()).isEqualTo(3);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM catalog_spec_tasks WHERE product_kind='accessory' AND product_id=? AND store_id=0 AND handled=FALSE",Long.class,id)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_prices WHERE sku_id IN (?,?)",Long.class,first,second)).isEqualTo(4L);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_guide_prices WHERE sku_id IN (?,?) AND price=40",Long.class,first,second)).isEqualTo(2L);
    assertThat(jdbc.queryForObject("SELECT price FROM accessory_product_guide_prices WHERE sku_id=?",java.math.BigDecimal.class,original))
        .isEqualByComparingTo("37");
    supplied.withArray("variants").remove(2);
    supplied.withArray("variants").remove(1);
    supplied.put("status","selling").put("expectedSpecRevision",supplied.path("specRevision").asLong());
    fullIdentity("supply-chain");
    var removed = (ObjectNode)data(mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json")
        .content(json.writeValueAsBytes(supplied))));
    assertThat(operationRecord(id).path("variants").size()).isOne();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_variants WHERE id IN (?,?) AND spec_deleted=TRUE",Long.class,first,second)).isEqualTo(2L);
    fullIdentity("supply-chain");
    var stale = (ObjectNode) priced;
    stale.put("expectedSpecRevision", removed.path("specRevision").asLong());
    mvc.perform(put("/api/admin/accessory-products/pricing/{id}",id).contentType("application/json")
        .content(json.writeValueAsBytes(stale))).andExpect(status().isBadRequest());
    fullIdentity("supply-chain");
    removed.put("status","selling").put("expectedSpecRevision",removed.path("specRevision").asLong());
    removed.withArray("variants").addObject().put("variantLabel","1.8米").put("displayMode","single").put("stock",2).put("costPrice",20);
    var again = data(mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(removed))));
    assertThat(again.path("variants").get(1).path("id").asLong()).isNotIn(first,second);
    pricePending(again, 20);
    assertThat(operationRecord(id).path("variants").size()).isEqualTo(2);
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(booleans = {false, true})
  void publishedSpecificationSortPersistsWithoutChangingSkuData(boolean layered) throws Exception {
    jdbc.update("""
        INSERT INTO product_attributes (id,name,scope,value_type,attribute_role,created_by_account_id)
        VALUES (99022,'颜色','accessory','text','sales',1),(99023,'尺寸','accessory','text','sales',1)
        """);
    ObjectNode draft = sourceFixture("平台发布", "warehouse", true, false, List.of(99022L, 99023L));
    long id = draft.path("id").asLong();
    var first = (ObjectNode) draft.withArray("variants").get(0);
    var second = draft.withArray("variants").addObject()
        .put("variantLabel", "另一规格").put("displayMode", "single").put("stock", 2).put("costPrice", 30);
    if (layered) {
      draft.set("specDimensions", json.readTree("""
          [{"key":"attribute_99022","name":"颜色","values":["白","黑"]},
           {"key":"attribute_99023","name":"尺寸","values":["大","小"]}]
          """));
      first.put("displayMode", "layered").putObject("salesAttributes").put("attribute_99022", "白").put("attribute_99023", "大");
      second.put("displayMode", "layered").putObject("salesAttributes").put("attribute_99022", "黑").put("attribute_99023", "小");
    }
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id)
        .contentType("application/json").content(json.writeValueAsBytes(draft))));
    receive(sourceRecord(id), 0, 2);
    pricePending(sourceRecord(id), 30);
    sourceStatus(id, "selling");
    ObjectNode saved = sourceRecord(id);
    var oldRows = saved.withArray("variants").deepCopy();
    long revision = saved.path("specRevision").asLong();
    saved.put("expectedSpecRevision", revision).put("status", saved.path("sourceStatus").asText());
    saved.putArray("variants").add(oldRows.get(1)).add(oldRows.get(0));
    if (layered) {
      var dimensions = saved.withArray("specDimensions").deepCopy();
      ((ObjectNode) dimensions.get(1)).putArray("values").add("小").add("大");
      saved.putArray("specDimensions").add(dimensions.get(1)).add(dimensions.get(0));
    }
    data(mvc.perform(put("/api/admin/accessory-products/{id}/edit", id)
        .contentType("application/json").content(json.writeValueAsBytes(saved))));
    var refreshed = sourceRecord(id);
    assertThat(refreshed.path("specRevision").asLong()).isGreaterThan(revision);
    assertThat(refreshed.path("specDimensions")).isEqualTo(saved.path("specDimensions"));
    assertThat(refreshed.path("totalStock").asInt()).isEqualTo(7);
    var actualRows = refreshed.withArray("variants");
    assertThat(actualRows).hasSize(2);
    for (int i = 0; i < 2; i++) {
      JsonNode expected = oldRows.get(layered ? i : 1 - i);
      JsonNode actual = actualRows.get(i);
      for (String field : List.of("id", "variantLabel", "salesAttributes", "stock", "costPrice")) {
        assertThat(actual.path(field)).as(field).isEqualTo(expected.path(field));
      }
    }
    mvc.perform(put("/api/admin/accessory-products/{id}/edit", id)
        .contentType("application/json").content(json.writeValueAsBytes(saved)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(CatalogSpecChanges.STALE));
  }

  @Test void draftCanBeRenamedButReturningToWarehouseKeepsShelfHistory() throws Exception {
    ObjectNode draft = sourceFixture("平台发布","warehouse");
    long id = draft.path("id").asLong();
    ((ObjectNode)draft.path("variants").get(0)).put("variantLabel","1.5米");
    assertThat(data(mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json")
        .content(json.writeValueAsBytes(draft)))).path("firstShelved").asBoolean()).isFalse();
    sourceStatus(id,"selling");
    sourceStatus(id,"offShelf");
    var old = sourceRecord(id);
    assertThat(old.path("firstShelved").asBoolean()).isTrue();
    ((ObjectNode)old.path("variants").get(0)).put("variantLabel","1.8米");
    mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(old)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(CatalogSpecChanges.LOCKED));
    long originalSku = old.path("variants").get(0).path("id").asLong();
    long originalRevision = old.path("specRevision").asLong();
    old.withArray("variants").removeAll();
    mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json")
        .content(json.writeValueAsBytes(old)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("至少保留一个规格"));
    ObjectNode retained = sourceRecord(id);
    assertThat(retained.path("specRevision").asLong()).isEqualTo(originalRevision);
    assertThat(retained.path("variants").size()).isEqualTo(1);
    assertThat(retained.path("variants").get(0).path("id").asLong()).isEqualTo(originalSku);
    assertThat(retained.path("variants").get(0).path("variantLabel").asText()).isEqualTo("1.5米");
    assertThat(retained.path("totalStock").asInt()).isEqualTo(5);
    assertThat(retained.path("effectiveStatus").asText()).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id)).isEqualTo("warehouse");

    retained.put("expectedSpecRevision", originalRevision);
    retained.putArray("variants").addObject().put("variantLabel", "1.8米").put("displayMode", "single")
        .put("allowOversell", true).put("stock", 5).put("costPrice", 10);
    JsonNode replaced = data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json")
        .content(json.writeValueAsBytes(retained))));
    assertThat(replaced.path("variants").size()).isEqualTo(1);
    assertThat(replaced.path("variants").get(0).path("id").asLong()).isNotEqualTo(originalSku);
    assertThat(replaced.path("totalStock").asInt(-1)).isZero();
    receive(replaced, 5);
    mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json")
        .content(json.writeValueAsBytes(retained)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(CatalogSpecChanges.STALE));
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"warehouse", "selling"})
  void arrivalRetainsCompleteSnapshotAndMediaAfterProductChanges(String initialStatus) throws Exception {
    ObjectNode created = sourceFixture("平台发布", initialStatus, true, false);
    long id = created.path("id").asLong();
    if ("warehouse".equals(initialStatus)) { sourceStatus(id, "selling"); }
    long logId = jdbc.queryForObject("SELECT id FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' AND operation_type='CREATE'", Long.class, id);
    String saved = jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE id=?", String.class, logId);
    JsonNode snapshot = json.readTree(saved);
    assertThat(snapshot.path("商品名称").path("after").asText()).isEqualTo("跨端商品");
    assertThat(snapshot.path("商品分类").path("after").asText()).isEqualTo("跨端测试分类");
    assertThat(snapshot.has("供应商")).isFalse();
    assertThat(snapshot.has("商品属性")).isTrue();
    assertThat(snapshot.path("销售规格").path("after").get(0).path("skuId").asLong())
        .isEqualTo(created.path("variants").get(0).path("id").asLong());
    assertThat(snapshot.has("指导价")).isFalse();
    assertThat(snapshot.has("层级价格")).isFalse();
    assertThat(jdbc.queryForObject("SELECT price FROM accessory_product_guide_prices WHERE accessory_product_id=?",BigDecimal.class,id)).isEqualByComparingTo("20");
    assertThat(jdbc.queryForObject("SELECT price FROM accessory_product_prices WHERE accessory_product_id=?",BigDecimal.class,id)).isEqualByComparingTo("15");
    assertThat(jdbc.queryForObject("SELECT after_status FROM accessory_operation_logs WHERE id=?",String.class,logId)).isEqualTo("soldOut");
    assertThat(snapshot.path("媒体").path("after").size()).isEqualTo(2);
    assertThat(snapshot.has("入仓价格")).isFalse();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM media_references WHERE business_domain='ACCESSORY_PRODUCT_LOG' AND business_id=? AND reference_kind='HISTORY'", Integer.class, logId)).isEqualTo(2);
    ObjectNode changed = sourceRecord(id);
    changed.put("status", "selling").put("name", "修改后的商品").put("detail", "<p>修改后的详情</p>");
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(changed))));
    jdbc.update("UPDATE suppliers SET name='修改后的供应商' WHERE id=99010");
    assertThat(jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE id=?", String.class, logId)).isEqualTo(saved);
    fullIdentity("admin");
    JsonNode detail = data(mvc.perform(get("/api/admin/accessory-products/operation-logs/{id}", logId)));
    JsonNode historical = json.readTree(detail.path("changeDetails").asText());
    assertThat(historical.path("宝贝详情").path("after").asText()).contains("待核对商品资料");
    assertThat(historical.path("媒体").path("after").get(0).path("resource").path("available").asBoolean()).isTrue();
    fullIdentity("supply-chain");
    mvc.perform(get("/api/admin/accessory-products/operation-logs/{id}", logId)).andExpect(status().isOk());
  }

  @Test
  void persistsFormOrderWithoutCreatingOrderOnlyLogsAndFreezesItOnEdit() throws Exception {
    for (long fieldId : List.of(99031L,99032L,99033L,99034L)) {
      jdbc.update("INSERT INTO product_attributes(id,name,scope,attribute_role,value_type,created_by_account_id) VALUES(?,?,?,?,'text',1)",fieldId,"排序属性"+fieldId,"accessory",fieldId<99033?"product":"sales");
    }
    long id = data(sourceRequest("平台发布", "warehouse", true, false, List.of(99031L,99032L,99033L,99034L))).path("id").asLong();
    receive(sourceRecord(id), 5);
    String originalLog = jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=?", String.class, id);
    ObjectNode request = sourceRecord(id);
    request.set("attributeDisplayOrder", json.readTree("{\"product\":[\"99032\",\"99031\"],\"sales\":[\"attribute_99034\",\"attribute_99033\"]}"));
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(request))));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=?", Long.class, id)).isEqualTo(1);
    ObjectNode persisted = sourceRecord(id);
    assertThat(persisted.path("attributeDisplayOrder")).isEqualTo(request.path("attributeDisplayOrder"));
    ((ObjectNode) persisted.path("variants").get(0)).put("variantLabel", "修改后的规格");
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content(json.writeValueAsBytes(persisted))));
    String edited = jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id DESC LIMIT 1", String.class, id);
    assertThat(json.readTree(edited).path("字段顺序").path("after")).isEqualTo(request.path("attributeDisplayOrder"));
    assertThat(jdbc.queryForObject("SELECT change_details FROM accessory_operation_logs WHERE product_id=? ORDER BY id LIMIT 1", String.class, id)).isEqualTo(originalLog);
  }

  @Test
  void sourceShelfChecksAllTierPricesBeforeConfirmAndAgainAtSubmission() throws Exception {
    long id = sourceFixture("平台发布", "warehouse").path("id").asLong();
    jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99551,'供应链补齐价格级别',1)");
    identityFor("supply-chain","all", "warehouse.view", "warehouse.shelf");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check", id))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品定价未完成")));
    mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content("{\"name\":\"跨端商品\",\"status\":\"selling\"}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品定价未完成")));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' AND operation_type='SHELF'",Long.class,id)).isZero();
    jdbc.update("""
        INSERT INTO accessory_product_prices
          (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)
        SELECT accessory_product_id,id,variant_label,99551,'供应链补齐价格级别',1.5,cost_price,cost_price*1.5,'manual'
        FROM accessory_product_variants WHERE accessory_product_id=?
        """,id);
    sqlSession.clearCache();
    data(mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check", id)));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("warehouse");
    data(mvc.perform(put("/api/admin/accessory-products/{id}", id).contentType("application/json").content("{\"name\":\"跨端商品\",\"status\":\"selling\"}")));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("selling");
  }

  @Test
  void pricingSheetOnlyReplacesSubmittedSkuLevelPairs() throws Exception {
    var product = sourceFixture("平台发布", "warehouse", false, true);
    long id = product.path("id").asLong(), sku = product.path("variants").get(0).path("id").asLong();
    String url = "/api/admin/accessory-products/pricing/{id}";
    var changes = json.createObjectNode().put("expectedSpecRevision", product.path("specRevision").asLong());
    var price = json.createObjectNode().put("skuId", sku).put("costPrice", 10).put("priceCoefficient", 2)
        .put("price", 20).put("priceSource", "manual");
    changes.putArray("guidePrices").add(price);
    identityFor("supply-chain", "all", "warehouse.view", "warehouse.edit");
    mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(changes)))
        .andExpect(status().isForbidden());
    fullIdentity("supply-chain");
    // A sheet snapshot must never silently set a missing cost. The original
    // editor can supply the explicit expected cost and one tier to start.
    mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(changes)))
        .andExpect(status().isBadRequest());
    var initial = changes.deepCopy();
    initial.remove("guidePrices");
    initial.putObject("expectedCosts").putNull(String.valueOf(sku));
    initial.putArray("markupPrices").add(price.deepCopy().put("storeLevelId", 99549)
        .put("priceCoefficient", 1.5).put("price", 15));
    var started = data(mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(initial))));
    assertThat(started.path("guidePrices").size()).isZero();
    assertThat(started.path("pricingStatus").asText()).isEqualTo("pending");
    JsonNode first = data(mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(changes))));
    assertThat(first.path("pricingStatus").asText()).isEqualTo("pending");
    assertThat(first.path("guidePrices").get(0).path("price").asInt()).isEqualTo(20);
    assertThat(first.path("markupPrices").size()).isOne();
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check", id)).andExpect(status().isBadRequest());

    jdbc.update("INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price) VALUES(99553,?,'另一规格',2,10)", id);
    jdbc.update("""
        INSERT INTO accessory_product_prices
          (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)
          VALUES (?,99553,'另一规格',99552,'日志缺价级别',1.8,10,18,'manual')
        """, id);
    sqlSession.clearCache();
    var stale = changes.deepCopy();
    stale.withArray("guidePrices").removeAll().add(price.deepCopy().put("costPrice", 12).put("price", 24));
    mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(stale)))
        .andExpect(status().isBadRequest());
    stale.putObject("expectedCosts").put(String.valueOf(sku), 10);
    mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(stale)))
        .andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM accessory_product_variants WHERE id=?", Integer.class, sku)).isEqualTo(10);
    changes.remove("guidePrices");
    var tiers = changes.putArray("markupPrices");
    tiers.add(price.deepCopy().put("storeLevelId", 99552));
    tiers.add(price.deepCopy().put("skuId", 99553).put("storeLevelId", 99549).put("priceCoefficient", 0).put("price", 0));
    for (int attempt = 0; attempt < 2; attempt++) {
      var result = data(mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(changes))));
      assertThat(result.path("markupPrices").size()).isEqualTo(4);
      assertThat(result.path("guidePrices").size()).isOne();
      assertThat(result.path("pricedCount").asInt()).isOne();
      assertThat(result.path("pricingStatus").asText()).isEqualTo("pending");
    }
    assertThat(jdbc.queryForList("SELECT price FROM accessory_product_prices WHERE accessory_product_id=? ORDER BY price", Integer.class, id))
        .containsExactly(0, 15, 18, 20);
    tiers.add(tiers.get(0).deepCopy());
    mvc.perform(put(url, id).contentType("application/json").content(json.writeValueAsBytes(changes)))
        .andExpect(status().isBadRequest());
  }

  @Test
  void warehouseAllowsMissingGuideAndCostEditButCannotPublish() throws Exception {
    var created = sourceFixture("平台发布","warehouse",false);
    long id=created.path("id").asLong(), skuId=created.path("variants").get(0).path("id").asLong();
    assertThat(created.path("pricingStatus").asText()).isEqualTo("pending");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT guide_price FROM accessory_products WHERE id=?", BigDecimal.class, id)).isNull();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_product_guide_prices WHERE accessory_product_id=?", Long.class, id)).isZero();
    pricingIdentity();
    mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id).contentType("application/json")
        .content("{\"variants\":[{\"skuId\":" + skuId + ",\"costPrice\":21}]}"))
        .andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM accessory_product_variants WHERE id=?", BigDecimal.class, skuId))
        .isEqualByComparingTo("21");
    fullIdentity("supply-chain");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品定价未完成")));
  }

  @Test
  void creationIgnoresCostAndShelfRequestAndPricingDistinguishesZeroFromMissing() throws Exception {
    var created = data(sourceRequest("平台发布","selling",true,false,List.of()));
    long id = created.path("id").asLong();
    assertThat(created.path("sourceStatus").asText()).isEqualTo("warehouse");
    assertThat(created.at("/variants/0").hasNonNull("costPrice")).isFalse();
    assertThat(created.path("totalStock").asInt()).isZero();
    assertThat(created.at("/variants/0/stock").asInt(-1)).isZero();
    receive(created, 5);
    assertThat(created.path("pricingStatus").asText()).isEqualTo("pending");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isBadRequest());
    var prices = pendingPrices(created, 0);
    identityFor("supply-chain", "all", "warehouse.view", "warehouse.edit");
    mvc.perform(put("/api/admin/accessory-products/pricing/{id}", id).contentType("application/json")
        .content(json.writeValueAsBytes(prices))).andExpect(status().isForbidden());
    pricePending(created, 0);
    var priced = sourceRecord(id);
    assertThat(priced.at("/variants/0/costPrice").isNumber()).isTrue();
    assertThat(priced.at("/variants/0/costPrice").decimalValue()).isEqualByComparingTo("0");
    assertThat(priced.path("pricingStatus").asText()).isEqualTo("priced");
    assertThat(priced.path("sourceStatus").asText()).isEqualTo("warehouse");
    mvc.perform(put("/api/admin/accessory-products/pricing/{id}", id).contentType("application/json")
        .content(json.writeValueAsBytes(prices))).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("成本价已变化，请刷新后重试"));
    sourceStatus(id, "selling");
    assertThat(sourceRecord(id).path("sourceStatus").asText()).isEqualTo("selling");
  }

  @Test
  void sourceShelfRequiresAtLeastOneStoreLevel() throws Exception {
    long id = sourceFixture("平台发布", "warehouse").path("id").asLong();
    jdbc.update("DELETE FROM accessory_product_prices WHERE accessory_product_id=?",id);
    jdbc.update("DELETE FROM accessory_markup_configurations WHERE store_level_id=99549");
    jdbc.update("DELETE FROM store_levels WHERE id=99549");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check", id))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("商品定价未完成")));
  }

  @ParameterizedTest
  @ValueSource(strings = {"guide", "cost", "stock", "image", "category"})
  void sourceShelfRejectsIncompleteProductInformation(String missing) throws Exception {
    long id = sourceFixture("平台发布", "warehouse").path("id").asLong();
    switch (missing) {
      case "guide" -> jdbc.update("DELETE FROM accessory_product_guide_prices WHERE accessory_product_id=?",id);
      case "cost" -> jdbc.update("UPDATE accessory_product_variants SET cost_price=NULL WHERE accessory_product_id=?",id);
      case "stock" -> jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=?",id);
      case "image" -> {
        jdbc.update("UPDATE accessory_products SET main_image_media_id=NULL WHERE id=?",id);
        jdbc.update("DELETE FROM media_references WHERE business_domain='ACCESSORY_PRODUCT' AND business_id=? AND field_key LIKE 'mainImage%'",id);
      }
      case "category" -> jdbc.update("UPDATE accessory_products SET category_id=NULL WHERE id=?",id);
      default -> throw new AssertionError(missing);
    }
    sqlSession.clearCache();
    identityFor("supply-chain","all", "warehouse.view", "warehouse.batch-shelf");
    if ("stock".equals(missing)) {
      mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isForbidden());
      mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content("{\"name\":\"跨端商品\",\"status\":\"selling\"}"))
          .andExpect(status().isForbidden());
      assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("warehouse");
      return;
    }
    byte[] checkResponse = mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id))
        .andExpect(status().isBadRequest()).andReturn().getResponse().getContentAsByteArray();
    String expectedMessage = json.readTree(checkResponse).path("message").asText();
    mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content("{\"name\":\"跨端商品\",\"status\":\"selling\"}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(expectedMessage));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("warehouse");
  }

  @Test
  void sourceShelfCheckUsesTheSourceActionAndRechecksPersistedStock() throws Exception {
    long id = sourceFixture("平台发布", "warehouse").path("id").asLong();
    String path = "/api/admin/accessory-products/{id}/source-shelf-check";
    identity("all", "warehouse.shelf");
    mvc.perform(get(path, id)).andExpect(status().isForbidden());
    identityFor("supply-chain", "all", "warehouse.view");
    mvc.perform(get(path, id)).andExpect(status().isForbidden());
    identityFor("supply-chain", "all", "warehouse.shelf");
    mvc.perform(get(path, id)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(true));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id)).isEqualTo("warehouse");
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=?", id);
    sqlSession.clearCache();
    mvc.perform(get(path, id)).andExpect(status().isForbidden());
    fullIdentity("supply-chain");
    mvc.perform(get(path,id)).andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.message").value("统一库存已售完，不能改变商品状态"));
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id)).isEqualTo("warehouse");
  }

  @Test
  void sourceShelfCheckPreservesFunctionDataAndClientBoundaries() throws Exception {
    long id = sourceFixture("平台发布", "warehouse").path("id").asLong();
    identityFor("supply-chain","all", "warehouse.view");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isForbidden());
    jdbc.update("UPDATE accessory_products SET created_by_account_id=2 WHERE id=?",id);
    sqlSession.clearCache();
    identityFor("supply-chain","self", "warehouse.view", "warehouse.shelf");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isForbidden());
    identity("all","warehouse.shelf");
    mvc.perform(get("/api/admin/accessory-products/{id}/source-shelf-check",id)).andExpect(status().isForbidden());
  }

  @ParameterizedTest
  @ValueSource(strings = {"warehouse", "selling"})
  void sourcePublishAndLaterShelfHaveDistinctLogs(String initialStatus) throws Exception {
    var created = data(sourceRequest("平台发布", initialStatus, true, false, List.of()));
    long id = created.path("id").asLong();
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id))
        .isEqualTo("warehouse");
    assertThat(jdbc.queryForList("SELECT operation_type FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' ORDER BY id", String.class, id))
        .containsExactly("CREATE");
    assertThat(jdbc.queryForObject("SELECT after_status FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' AND operation_type='CREATE'", String.class, id))
        .isEqualTo("soldOut");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=? AND business_client_code='admin' AND operation_type='SOURCE_SHELF'", Long.class, id))
        .isZero();

    receive(created, 5);
    pricePending(created, 10);
    sourceStatus(id, "selling");
    assertThat(jdbc.queryForList("SELECT operation_type FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' ORDER BY id", String.class, id))
        .containsExactly("CREATE", "PRICE_UPDATE", "SHELF");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=? AND business_client_code='admin' AND operation_type='SOURCE_SHELF'", Long.class, id))
        .isZero();
  }

  @org.junit.jupiter.params.ParameterizedTest
  @org.junit.jupiter.params.provider.ValueSource(strings = {"warehouse", "selling"})
  void sourceEditSavesInformationOnlyAndListChangesStatusSeparately(String initialStatus) throws Exception {
    long id = sourceFixture("平台发布", initialStatus).path("id").asLong();
    boolean offShelf = "selling".equals(initialStatus);
    String target = offShelf ? "warehouse" : "selling";
    String path = "/api/admin/accessory-products/{id}";
    ObjectNode edited = sourceRecord(id);
    edited.put("name", "编辑后商品").put("status", target);
    if (offShelf) { edited.put("operation", "offShelf").put("offShelfReason", "库存异常"); }

    mvc.perform(put(path + "/edit", id).contentType("application/json").content(json.writeValueAsBytes(edited)))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("请在商品列表执行上架或下架"));
    assertThat(sourceRecord(id).path("name").asText()).isEqualTo("跨端商品");

    edited.remove(List.of("status", "operation", "offShelfReason"));
    var saved = data(mvc.perform(put(path + "/edit", id).contentType("application/json").content(json.writeValueAsBytes(edited))));
    assertThat(saved.path("name").asText()).isEqualTo("编辑后商品");
    assertThat(saved.path("sourceStatus").asText()).isEqualTo(initialStatus);
    var editLog = jdbc.queryForMap("""
        SELECT before_status,after_status,change_details FROM accessory_operation_logs
        WHERE product_id=? AND business_client_code='supply-chain' AND operation_type='UPDATE'
        """, id);
    assertThat(editLog.get("before_status")).isEqualTo(initialStatus);
    assertThat(editLog.get("after_status")).isEqualTo(initialStatus);
    JsonNode editChanges = json.readTree((String) editLog.get("change_details"));
    assertThat(editChanges.has("状态")).isFalse();
    assertThat(editChanges.path("商品名称").path("after").asText()).isEqualTo("编辑后商品");

    ObjectNode statusAction = sourceRecord(id).put("status", target).put("name", "状态操作不写入的名称");
    if (offShelf) { statusAction.put("operation", "offShelf").put("offShelfReason", "库存异常"); }
    var transitioned = data(mvc.perform(put(path, id).contentType("application/json").content(json.writeValueAsBytes(statusAction))));
    assertThat(transitioned.path("sourceStatus").asText()).isEqualTo(target);
    assertThat(transitioned.path("name").asText()).isEqualTo("编辑后商品");
    assertThat(jdbc.queryForList("""
        SELECT operation_type FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' ORDER BY id
        """, String.class, id)).containsExactlyElementsOf(offShelf
            ? List.of("CREATE", "PRICE_UPDATE", "SHELF", "UPDATE", "OFF_SHELF")
            : List.of("CREATE", "PRICE_UPDATE", "UPDATE", "SHELF"));
  }

  @Test void removingSavedDimensionValueKeepsOtherSkusAndCreatesRemovalTasks() throws Exception {
    jdbc.update("""
        INSERT INTO product_attributes (id,name,scope,value_type,attribute_role,created_by_account_id)
        VALUES (99022,'颜色','accessory','text','sales',1),(99023,'尺寸','accessory','text','sales',1)
        """);
    ObjectNode product = sourceFixture("平台发布", "warehouse", true, false, List.of(99022L, 99023L));
    long id = product.path("id").asLong();
    String path = "/api/admin/accessory-products/{id}/edit";
    product.set("specDimensions", json.readTree("""
        [{"key":"attribute_99022","name":"颜色","values":["白","黑"]},
         {"key":"attribute_99023","name":"尺寸","values":["大","小","中"]}]
        """));
    var first = (ObjectNode) product.withArray("variants").get(0);
    first.put("displayMode", "layered").put("variantLabel", "白 / 大")
        .putObject("salesAttributes").put("attribute_99022", "白").put("attribute_99023", "大");
    for (String[] combination : List.of(new String[]{"黑", "大", "2"}, new String[]{"白", "小", "3"}, new String[]{"黑", "中", "4"})) {
      product.withArray("variants").addObject().put("displayMode", "layered")
          .put("variantLabel", combination[0] + " / " + combination[1]).put("stock", Integer.parseInt(combination[2]))
          .put("costPrice", 25).putObject("salesAttributes")
          .put("attribute_99022", combination[0]).put("attribute_99023", combination[1]);
    }
    data(mvc.perform(put(path, id).contentType("application/json").content(json.writeValueAsBytes(product))));
    receive(sourceRecord(id), 0, 2, 3, 4);
    pricePending(sourceRecord(id), 25);
    sourceStatus(id, "selling");
    ObjectNode edit = sourceRecord(id);
    List<JsonNode> kept = new java.util.ArrayList<>();
    List<Long> removed = new java.util.ArrayList<>();
    for (var variant : edit.withArray("variants")) {
      if ("大".equals(variant.path("salesAttributes").path("attribute_99023").asText())) removed.add(variant.path("id").asLong());
      else kept.add(variant);
    }
    assertThat(removed).hasSize(2);
    assertThat(kept).hasSize(2);
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99026,1,'规格测试门店','cityPartner','enabled')");
    jdbc.update("""
        INSERT INTO store_accessory_products(edit_version,tenant_id,store_id,accessory_product_id,status,selected_by_account_id)
        VALUES(UUID(),1,99026,?,'warehouse',1)
        """, id);
    edit.put("status", edit.path("sourceStatus").asText())
        .put("expectedSpecRevision", edit.path("specRevision").asLong()).put("totalStock", 7);
    ((ObjectNode) edit.withArray("specDimensions").get(1)).putArray("values").add("小").add("中");
    edit.putArray("variants").addAll(kept);
    var updated = data(mvc.perform(put(path, id).contentType("application/json").content(json.writeValueAsBytes(edit))));
    assertThat(updated.path("totalStock").asInt()).isEqualTo(7);
    assertThat(updated.path("specDimensions").get(1).path("values")).isEqualTo(json.createArrayNode().add("小").add("中"));
    var updatedSkuIds = java.util.stream.StreamSupport.stream(updated.withArray("variants").spliterator(), false)
        .map(row -> row.path("id").asLong()).toList();
    assertThat(updatedSkuIds).containsExactlyElementsOf(kept.stream().map(row -> row.path("id").asLong()).toList());
    assertThat(jdbc.queryForList("""
        SELECT sku_id FROM catalog_spec_tasks WHERE product_kind=? AND product_id=?
          AND store_id=0 AND task_state='removed' AND handled=FALSE
        """, Long.class, "accessory", id)).isEmpty();
    assertThat(jdbc.queryForList("""
        SELECT sku_id FROM catalog_spec_tasks WHERE product_kind=? AND product_id=?
          AND store_id=99026 AND task_state='removed' AND handled=FALSE
        """, Long.class, "accessory", id)).containsExactlyInAnyOrderElementsOf(removed);
    var log = json.readTree(jdbc.queryForObject("""
        SELECT change_details FROM accessory_operation_logs WHERE product_id=?
          AND business_client_code='supply-chain' AND operation_type='UPDATE' ORDER BY id DESC LIMIT 1
        """, String.class, id));
    assertThat(log.at("/总库存/before").asInt()).isEqualTo(14);
    assertThat(log.at("/总库存/after").asInt()).isEqualTo(7);

    edit.put("expectedSpecRevision", updated.path("specRevision").asLong()).putArray("variants");
    mvc.perform(put(path, id).contentType("application/json").content(json.writeValueAsBytes(edit)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("至少保留一个规格"));
  }

  private ObjectNode sourceFixture(String publisher,String status) throws Exception {
    return sourceFixture(publisher, status, true);
  }
  private ObjectNode sourceFixture(String publisher,String status,boolean configureGuide) throws Exception {
    return sourceFixture(publisher, status, configureGuide, false);
  }
  private ObjectNode sourceFixture(String publisher,String status,boolean configureGuide,boolean missingTier) throws Exception {
    return sourceFixture(publisher,status,configureGuide,missingTier,List.of());
  }
  private ObjectNode sourceFixture(String publisher,String status,boolean configureGuide,boolean missingTier,List<Long> templateFields) throws Exception {
    ObjectNode created = (ObjectNode)data(sourceRequest(publisher,status,configureGuide,missingTier,templateFields));
    long id = created.path("id").asLong();
    receive(created, 5);
    if (configureGuide) pricePending(created, 10);
    if ("selling".equals(status) && "平台发布".equals(publisher)) sourceStatus(id, "selling");
    return sourceRecord(id);
  }
  private void receive(JsonNode product, int... quantities) throws Exception {
    InventoryStockFixtures.receive(mvc, jdbc, "accessory", product, quantities);
    sqlSession.clearCache();
  }

  private void pricingIdentity() {
    var user = new CurrentIdentity(1L, 1L, 1L, 1L, "supply-chain", null, null, "定价测试", "all",
        List.of("OPERATOR"), List.of("supply-chain.accessory-pricing.all.view", "supply-chain.accessory-pricing.all.price"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
  }

  private ObjectNode pendingPrices(JsonNode product, int cost) {
    var request = json.createObjectNode();
    request.put("expectedSpecRevision", product.path("specRevision").asLong());
    var expected = request.putObject("expectedCosts");
    var guides = request.putArray("guidePrices");
    var tiers = request.putArray("markupPrices");
    var levels = jdbc.queryForList("SELECT store_level_id FROM accessory_markup_configurations WHERE id IN (99549,99550)", Long.class);
    for (var variant : product.path("variants")) {
      if (variant.hasNonNull("costPrice")) continue;
      long sku = variant.path("id").asLong();
      expected.putNull(String.valueOf(sku));
      guides.addObject().put("skuId", sku).put("variantLabel", variant.path("variantLabel").asText())
          .put("costPrice", cost).put("priceCoefficient", 2).put("price", cost * 2).put("priceSource", "auto");
      for (long level : levels) {
        tiers.addObject().put("skuId", sku).put("variantLabel", variant.path("variantLabel").asText())
            .put("storeLevelId", level).put("costPrice", cost).put("priceCoefficient", 1.5)
            .put("price", cost * 1.5).put("priceSource", "auto").put("sourceConfigurationId", level);
      }
    }
    return request;
  }

  private void pricePending(JsonNode product, int cost) throws Exception {
    pricingIdentity();
    data(mvc.perform(put("/api/admin/accessory-products/pricing/{id}", product.path("id").asLong())
        .contentType("application/json").content(json.writeValueAsBytes(pendingPrices(product, cost)))));
    fullIdentity("supply-chain");
  }

  private ResultActions sourceRequest(String publisher,String status,boolean configureGuide,boolean missingTier,List<Long> templateFields) throws Exception {
    jdbc.update("INSERT INTO product_categories (id,name,scope,created_by_account_id) VALUES (99010,'跨端测试分类','accessory',1)");
    jdbc.update("INSERT INTO suppliers (id,name,owner_scope,owner_id,created_by_account_id) VALUES (99010,'跨端测试供应商','platform',0,1)");
    jdbc.update("INSERT INTO supplier_supply_type_links (supplier_id,supply_type_id) VALUES (99010,3)");
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(99549,'基础级别',1)");
    jdbc.update("INSERT INTO accessory_markup_configurations(id,name,store_level_id,price_coefficient,status,legacy_seeded,sort_order) VALUES(99549,'基础级别',99549,1.5,'enabled',FALSE,1)");
    if (missingTier) {
      jdbc.update("INSERT INTO store_levels (id,name,sort_order) VALUES (99552,'日志缺价级别',1)");
    }
    if (configureGuide) {
      jdbc.update("INSERT INTO accessory_guide_price_settings (id,price_coefficient) VALUES (1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    } else {
      jdbc.update("DELETE FROM accessory_guide_price_settings");
    }
    fullIdentity("supply-chain");
    ObjectNode payload=(ObjectNode)json.readTree("""
        {"name":"跨端商品","categoryId":99010,"detail":"<p>待核对商品资料</p>",
         "attributes":[],"variants":[{"variantLabel":"单规格","displayMode":"single","stock":5,"costPrice":10}]}
        """);
    payload.put("mainImageMediaId",upload("image/png","source.png")).put("videoMediaId",upload("video/webm","source.webm"));
    payload.put("publisherType",publisher).put("status",status);
    return mvc.perform(post("/api/admin/accessory-products").contentType("application/json").content(json.writeValueAsBytes(com.zdm.platform.support.ProductAttributeVersionFixtures.bind(jdbc,json,payload,templateFields))));
  }
  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void supplierSpecImagesRoundTripAndValidate(boolean layered) throws Exception {
    jdbc.update("""
        INSERT INTO product_attributes (id,name,scope,value_type,attribute_role,created_by_account_id)
        VALUES (99022,'颜色','accessory','text','sales',1),(99023,'尺寸','accessory','text','sales',1)
        """);
    var draft = sourceFixture("平台发布", "warehouse", true, false, List.of(99022L,99023L));
    long id = draft.path("id").asLong();
    long image = upload("image/png", "spec.png");
    String field = layered ? "attribute_99022" : "specText";
    String path = "/api/admin/accessory-products/{id}/edit";
    var first = (ObjectNode) draft.withArray("variants").get(0);
    first.putObject("specImage").put("field",field).put("mediaId",image);
    if (layered) {
      draft.set("specDimensions", json.readTree("""
          [{"key":"attribute_99022","name":"颜色","values":["白"],"withImage":true},
           {"key":"attribute_99023","name":"尺寸","values":["大","小"]}]
          """));
      first.put("displayMode","layered").putObject("salesAttributes").put("attribute_99022","白").put("attribute_99023","大");
      var second = first.deepCopy();
      second.remove("id");
      second.put("variantLabel","白 小");
      ((ObjectNode)second.get("salesAttributes")).put("attribute_99023","小");
      draft.withArray("variants").add(second);
    }
    draft.put("expectedSpecRevision",draft.path("specRevision").asLong());
    var saved = data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(draft))));
    if (layered) pricePending(saved, 10);
    var read = sourceRecord(id);
    assertThat(read.path("variants")).hasSize(layered ? 2 : 1);
    for (var row : read.path("variants")) {
      assertThat(row.path("specImage").path("field").asText()).isEqualTo(field);
      assertThat(row.path("specImage").path("mediaId").asLong()).isEqualTo(image);
      assertThat(row.path("specImage").path("url").asText()).startsWith("/api/open/media/");
    }
    assertThat(saved.at("/variants/0/specImage")).isEqualTo(read.at("/variants/0/specImage"));
    read.put("expectedSpecRevision",read.path("specRevision").asLong());
    var invalid = read.deepCopy();
    if (layered) ((ObjectNode)invalid.at("/variants/1/specImage")).put("field","attribute_99023");
    else ((ObjectNode)invalid.at("/variants/0/specImage")).put("mediaId",read.path("videoMediaId").asLong());
    mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(invalid)))
        .andExpect(status().isBadRequest());
    assertThat(sourceRecord(id).at("/variants/0/specImage")).isEqualTo(saved.at("/variants/0/specImage"));
    long addLog = latestImageEdit(id);
    long replacement = upload("image/png", "replacement.png");
    for (var row : read.path("variants")) ((ObjectNode) row.get("specImage")).put("mediaId", replacement);
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(read))));
    long replaceLog = latestImageEdit(id);
    read = sourceRecord(id);
    read.put("expectedSpecRevision", read.path("specRevision").asLong());
    for (var row : read.path("variants")) ((ObjectNode)row).putNull("specImage");
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(read))));
    assertThat(sourceRecord(id).at("/variants/0").has("specImage")).isFalse();
    long removeLog = latestImageEdit(id);
    if (layered) {
      var empty = sourceRecord(id);
      assertThat(empty.at("/specDimensions/0/withImage").asBoolean()).isTrue();
      empty.put("expectedSpecRevision", empty.path("specRevision").asLong());
      ((ObjectNode)empty.at("/specDimensions/1")).put("withImage", true);
      mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(empty)))
          .andExpect(status().isBadRequest());
    }
    assertThat(removeLog).isGreaterThan(replaceLog);
    assertThat(replaceLog).isGreaterThan(addLog);
    String logs = "/api/admin/accessory-products/operation-logs/{id}";
    var added = json.readTree(data(mvc.perform(get(logs, addLog))).path("changeDetails").asText());
    assertThat(added.at("/销售规格/before/0").has("specImage")).isFalse();
    assertThat(added.at("/销售规格/after/0/specImage/mediaId").asLong()).isEqualTo(image);
    var edited = data(mvc.perform(get(logs, replaceLog)));
    assertThat(edited.path("operationSummary").asText()).isEqualTo("该商品销售规格已被修改");
    var changes = json.readTree(edited.path("changeDetails").asText());
    assertThat(changes.has("媒体")).isFalse();
    assertThat(changes.has("层级价格")).isFalse();
    assertThat(changes.has("指导价")).isFalse();
    for (String side : List.of("before", "after")) {
      var rows = changes.path("销售规格").path(side);
      assertThat(rows).hasSize(layered ? 2 : 1);
      for (var row : rows) {
        assertThat(row.hasNonNull("skuId")).isTrue();
        assertThat(row.hasNonNull("costPrice")).isTrue();
        assertThat(row.hasNonNull("stock")).isTrue();
        assertThat(row.at("/specImage/field").asText()).isEqualTo(field);
        assertThat(row.at("/specImage/mediaId").asLong()).isEqualTo(side.equals("before") ? image : replacement);
        assertThat(row.at("/specImage/resource/url").asText()).startsWith("/api/open/media/");
      }
      if (layered) assertThat(changes.path("规格维度").path(side)).hasSize(2);
    }
    assertThat(changes.at("/销售规格/before/0/specImage/resource/url"))
        .isEqualTo(saved.at("/variants/0/specImage/url"));
    var removed = json.readTree(data(mvc.perform(get(logs, removeLog))).path("changeDetails").asText());
    assertThat(removed.at("/销售规格/before/0/specImage/mediaId").asLong()).isEqualTo(replacement);
    assertThat(removed.at("/销售规格/after/0").has("specImage")).isFalse();
    assertThat(jdbc.queryForObject("""
        SELECT COUNT(*) FROM media_references WHERE business_domain='ACCESSORY_PRODUCT_LOG' AND business_id=?
          AND reference_kind='HISTORY' AND media_id IN (?,?)
        """, Integer.class, replaceLog, image, replacement)).isEqualTo(2);
    var active = sourceRecord(id);
    active.put("expectedSpecRevision", active.path("specRevision").asLong());
    if (!layered) {
      var other = (ObjectNode) active.at("/variants/0").deepCopy();
      other.remove("id");
      active.withArray("variants").add(other.put("variantLabel","另一款"));
    }
    long retained = upload("image/png", "retained.png");
    for (var row : active.path("variants")) {
      ((ObjectNode)row).putObject("specImage").put("field",field).put("mediaId",retained);
    }
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(active))));
    var independent = sourceRecord(id);
    long isolated = upload("image/png", "sku-only.png");
    independent.put("expectedSpecRevision", independent.path("specRevision").asLong());
    ((ObjectNode)independent.at("/variants/0/specImage")).put("mediaId", isolated);
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(independent))));
    var clearing = sourceRecord(id);
    assertThat(clearing.at("/variants/0/specImage/mediaId").asLong()).isEqualTo(isolated);
    assertThat(clearing.at("/variants/1/specImage/mediaId").asLong()).isEqualTo(retained);
    clearing.put("expectedSpecRevision", clearing.path("specRevision").asLong());
    ((ObjectNode)clearing.at("/variants/0")).putNull("specImage");
    ((ObjectNode)clearing.at("/variants/1")).remove("specImage");
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(clearing))));
    var deleting = sourceRecord(id);
    assertThat(deleting.at("/variants/0").has("specImage")).isFalse();
    assertThat(deleting.at("/variants/1/specImage/mediaId").asLong()).isEqualTo(retained);
    deleting.put("expectedSpecRevision", deleting.path("specRevision").asLong());
    var retired = (ObjectNode)deleting.withArray("variants").remove(1);
    if (layered) ((ObjectNode)deleting.at("/specDimensions/1")).putArray("values").add("大");
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(deleting))));
    long deletionLog = latestImageEdit(id);
    var restoring = sourceRecord(id);
    var archived = restoring.at("/specChanges/0/snapshot/variant/specImage");
    assertThat(archived.path("mediaId").asLong()).isEqualTo(retained);
    assertThat(archived.path("url").asText()).startsWith("/api/open/media/");
    restoring.put("expectedSpecRevision", restoring.path("specRevision").asLong());
    if (layered) ((ObjectNode)restoring.at("/specDimensions/1")).putArray("values").add("大").add("小");
    retired.put("reactivatedFromSkuId", retired.remove("id").asLong());
    restoring.withArray("variants").add(retired);
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(restoring))));
    assertThat(sourceRecord(id).at("/variants/1/specImage/mediaId").asLong()).isEqualTo(retained);
    assertThat(sourceRecord(id).at("/variants/0").has("specImage")).isFalse();
    var deletion = json.readTree(data(mvc.perform(get(logs, deletionLog))).path("changeDetails").asText());
    long deletedId = retired.path("reactivatedFromSkuId").asLong();
    var deletedRow = imageLogRow(deletion, "after", deletedId);
    assertThat(deletedRow.path("specRemoval").asText()).isEqualTo("handled");
    assertThat(deletedRow.at("/specImage/mediaId").asLong()).isEqualTo(retained);
    assertThat(deletedRow.at("/specImage/resource/url")).isEqualTo(archived.get("url"));
    assertThat(imageLogRow(deletion, "before", deletedId).get("specImage")).isEqualTo(deletedRow.get("specImage"));
    // A legacy removal omitted the picture; a newly recorded explicit null must stay empty.
    var legacy = deletion.deepCopy();
    var legacyRow = (ObjectNode)imageLogRow(legacy, "after", deletedId);
    legacyRow.remove("specImage");
    CatalogSpecImageLog.resolve(legacy.path("销售规格"), json, mediaHistory);
    assertThat(legacyRow.at("/specImage/resource/url")).isEqualTo(archived.get("url"));
    legacyRow.putNull("specImage");
    CatalogSpecImageLog.resolve(legacy.path("销售规格"), json, mediaHistory);
    assertThat(legacyRow.get("specImage").isNull()).isTrue();

    var again = sourceRecord(id);
    again.put("expectedSpecRevision", again.path("specRevision").asLong());
    var sku = again.withArray("variants").remove(1).path("id").asText();
    if (layered) ((ObjectNode)again.at("/specDimensions/1")).putArray("values").add("大");
    long last = upload("image/png", "before-delete.png");
    again.putObject("removedSpecImages").putObject(sku).put("field",field).put("mediaId",last);
    data(mvc.perform(put(path,id).contentType("application/json").content(json.writeValueAsBytes(again))));
    assertThat(sourceRecord(id).at("/specChanges/0/snapshot/variant/specImage/mediaId").asLong()).isEqualTo(last);
    var logged = json.readTree(data(mvc.perform(get(logs, latestImageEdit(id)))).path("changeDetails").asText());
    assertThat(imageLogRow(logged, "after", deletedId).at("/specImage/mediaId").asLong()).isEqualTo(last);
    assertThat(imageLogRow(logged, "before", deletedId).at("/specImage/mediaId").asLong()).isEqualTo(retained);
    fullIdentity("admin");
    mvc.perform(get(logs, replaceLog)).andExpect(status().isOk()).andExpect(jsonPath("$.data.id").value(replaceLog));
  }

  private JsonNode imageLogRow(JsonNode changes, String side, long sku) {
    for (var row : changes.path("销售规格").path(side)) {
      if (row.path("skuId").asLong() == sku) return row;
    }
    throw new AssertionError("销售规格日志缺少 SKU " + sku);
  }

  private long latestImageEdit(long id) {
    return jdbc.queryForObject("""
        SELECT MAX(id) FROM accessory_operation_logs WHERE product_id=?
          AND business_client_code='supply-chain' AND operation_type='UPDATE'
        """, Long.class, id);
  }

  private ObjectNode sourceRecord(long id) throws Exception {
    fullIdentity("supply-chain");
    for(JsonNode row:data(mvc.perform(get("/api/admin/accessory-products")))) if(row.path("id").asLong()==id) return (ObjectNode)row;
    throw new AssertionError("来源商品不存在");
  }
  private JsonNode operationRecord(long id) throws Exception {
    fullIdentity("admin");
    for(JsonNode row:data(mvc.perform(get("/api/admin/accessory-products")))) if(row.path("id").asLong()==id) return row;
    return null;
  }
  private void updateCostOutsideEditor(long id, long skuId, int cost) throws Exception {
    fullIdentity("supply-chain");
    ObjectNode request = json.createObjectNode();
    request.putArray("variants").addObject().put("skuId", skuId).put("costPrice", cost);
    data(mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
        .contentType("application/json").content(json.writeValueAsBytes(request))));
  }

  private void sourceStatus(long id,String target) throws Exception {
    ObjectNode row=sourceRecord(id);row.put("status","offShelf".equals(target) ? "warehouse" : target).put("operation", "offShelf".equals(target) ? "offShelf" : null).put("offShelfReason","库存异常");
    data(mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(row))));
  }
  @Test void sourcePricePermissionOnlyChangesWarehouseAndSellingCosts() throws Exception {
    ObjectNode created = sourceFixture("平台发布", "warehouse");
    long id = created.path("id").asLong();
    long skuId = created.path("variants").get(0).path("id").asLong();
    for (String[] state : new String[][] {{"warehouse", "warehouse"}, {"selling", "selling"}}) {
      jdbc.update("UPDATE accessory_products SET source_status=? WHERE id=?", state[0], id);
      sqlSession.clearCache();
      String payload = "{\"variants\":[{\"skuId\":" + skuId + ",\"costPrice\":21}],\"name\":\"夹带名称\"}";
      identityFor("supply-chain", "all", state[1] + ".view", state[1] + ".price");
      mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
          .contentType("application/json").content(payload)).andExpect(status().isForbidden());
      identityFor("supply-chain", "all", state[1] + ".view", state[1] + ".edit");
      mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
          .contentType("application/json").content(payload)).andExpect(status().isForbidden());
      pricingIdentity();
      mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
          .contentType("application/json").content(payload)).andExpect(status().isOk());
      assertThat(jdbc.queryForObject("SELECT cost_price FROM accessory_product_variants WHERE id=?", BigDecimal.class, skuId))
          .isEqualByComparingTo("21");
      assertThat(jdbc.queryForObject("SELECT name FROM accessory_products WHERE id=?", String.class, id)).isEqualTo("跨端商品");
      assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?", String.class, id)).isEqualTo(state[0]);
    }
    jdbc.update("UPDATE accessory_products SET source_status='recycle' WHERE id=?", id);
    sqlSession.clearCache();
    pricingIdentity();
    mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
        .contentType("application/json").content("{\"variants\":[{\"skuId\":" + skuId + ",\"costPrice\":22}]}"))
        .andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM accessory_product_variants WHERE id=?", BigDecimal.class, skuId))
        .isEqualByComparingTo("21");
    jdbc.update("UPDATE accessory_products SET source_status='soldOut' WHERE id=?", id);
    sqlSession.clearCache();
    pricingIdentity();
    mvc.perform(put("/api/admin/accessory-products/{id}/source-costs", id)
        .contentType("application/json").content("{\"variants\":[{\"skuId\":" + skuId + ",\"costPrice\":22}]}"))
        .andExpect(status().isForbidden());
  }
  @Test void sourcePublicationAndCostStayVisibleAcrossSupervisionAndRepublication() throws Exception {
    var product = sourceFixture("平台发布","warehouse");
    long id = product.path("id").asLong(), sku = product.path("variants").get(0).path("id").asLong();
    assertThat(operationRecord(id)).isNull();
    assertThat(sourceRecord(id).path("effectiveStatus").asText()).isEqualTo("warehouse");
    sourceStatus(id,"selling");
    assertThat(operationRecord(id).path("effectiveStatus").asText()).isEqualTo("selling");
    sourceStatus(id,"offShelf");
    assertThat(operationRecord(id)).isNull();
    assertThat(sourceRecord(id).path("effectiveStatus").asText()).isEqualTo("warehouse");
    updateCostOutsideEditor(id,sku,30);
    sourceStatus(id,"recycle"); sourceStatus(id,"warehouse");
    sourceStatus(id,"selling");
    assertThat(operationRecord(id).path("guidePrices").get(0).path("price").asInt()).isEqualTo(60);
    updateCostOutsideEditor(id,sku,40);
    assertThat(operationRecord(id).path("guidePrices").get(0).path("price").asInt()).isEqualTo(80);
    sourceStatus(id,"offShelf"); sourceStatus(id,"recycle"); fullIdentity("supply-chain");
    data(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/admin/accessory-products/{id}",id)));
    assertThat(operationRecord(id)).isNull();
  }
  @ParameterizedTest
  @ValueSource(strings = {"warehouse", "selling", "soldOut", "recycle"})
  void historicalOperationsStateCannotPurgeOrBlockSupply(String operationStatus) throws Exception {
    long id = sourceFixture("平台发布","selling").path("id").asLong();
    jdbc.update("UPDATE accessory_products SET status=?,operations_deleted=TRUE WHERE id=?",operationStatus,id);
    sqlSession.clearCache();
    assertThat(operationRecord(id).path("effectiveStatus").asText()).isEqualTo("selling");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/admin/accessory-products/{id}",id))
        .andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT source_status FROM accessory_products WHERE id=?",String.class,id)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=? AND operation_type='PURGE'",Long.class,id)).isZero();
  }
  @Test void deletingUnpublishedSourceDoesNotCreateOperationsLogs() throws Exception {
    long id = data(sourceRequest("平台发布", "warehouse", true, false, List.of())).path("id").asLong();
    receive(sourceRecord(id), 5);
    sourceStatus(id, "recycle");
    sourceStatus(id, "warehouse");
    sourceStatus(id, "recycle");
    data(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete("/api/admin/accessory-products/{id}", id)));
    assertThat(operationRecord(id)).isNull();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM accessory_operation_logs WHERE product_id=? AND business_client_code='admin'", Long.class, id)).isZero();
    assertThat(jdbc.queryForList("SELECT operation_type FROM accessory_operation_logs WHERE product_id=? AND business_client_code='supply-chain' ORDER BY id", String.class, id))
        .containsExactly("CREATE", "DELETE_TO_RECYCLE", "RESTORE", "DELETE_TO_RECYCLE", "PURGE");
  }

  @Test void importedProductsAlwaysEnterSourceWarehouseEvenWhenRequestAsksToPublish() throws Exception {
    ObjectNode created=sourceFixture("接口获取","selling");long id=created.path("id").asLong();
    assertThat(created.path("sourceStatus").asText()).isEqualTo("warehouse");
    assertThat(operationRecord(id)).isNull();
    assertThat(sourceRecord(id).path("effectiveStatus").asText()).isEqualTo("warehouse");
    sourceStatus(id,"selling");assertThat(operationRecord(id)).isNotNull();
  }
  @Test void soldOutEditingPreservesStatusStockAndOmittedSwitch() throws Exception {
    ObjectNode row = sourceFixture("平台发布", "warehouse");
    long id = row.path("id").asLong();
    String edit = "/api/admin/accessory-products/{id}/edit";
    ObjectNode variant = (ObjectNode) row.path("variants").get(0);
    assertThat(variant.path("allowOversell").isBoolean()).isTrue();
    assertThat(variant.path("allowOversell").asBoolean()).isFalse();
    row.remove("status");
    variant.put("stock", 0);
    mvc.perform(put(edit,id).contentType("application/json").content(json.writeValueAsBytes(row)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalStock").value(5));
    row.put("expectedSpecRevision", sourceRecord(id).path("specRevision").asLong());
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=?", id);
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE accessory_product_id=?", id);
    sqlSession.clearCache();
    variant.put("allowOversell", true);
    identityFor("supply-chain", "all", "sold-out.view", "sold-out.detail", "warehouse.edit");
    mvc.perform(put(edit,id).contentType("application/json").content(json.writeValueAsBytes(row))).andExpect(status().isForbidden());
    identityFor("supply-chain", "all", "sold-out.view", "sold-out.edit");
    var updated = (ObjectNode) data(mvc.perform(put(edit,id).contentType("application/json").content(json.writeValueAsBytes(row))));
    assertThat(updated.path("effectiveStatus").asText()).isEqualTo("soldOut");
    assertThat(updated.path("variants").get(0).path("allowOversell").asBoolean()).isTrue();
    updated.remove("status");
    ((ObjectNode) updated.path("variants").get(0)).remove("allowOversell");
    var retained = data(mvc.perform(put(edit,id).contentType("application/json").content(json.writeValueAsBytes(updated))));
    assertThat(retained.path("variants").get(0).path("allowOversell").asBoolean()).isTrue();
    assertThat(retained.path("totalStock").asInt()).isZero();
  }

  @Test void soldOutSourceRejectsGenericUpdateAndDeletion() throws Exception {
    long id=sourceFixture("平台发布","warehouse").path("id").asLong();
    jdbc.update("UPDATE accessory_products SET source_status='soldOut',total_stock=0 WHERE id=?",id);
    ObjectNode row=sourceRecord(id);row.put("status","soldOut");
    mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(row))).andExpect(status().isBadRequest());
    row.put("status","recycle");
    mvc.perform(put("/api/admin/accessory-products/{id}",id).contentType("application/json").content(json.writeValueAsBytes(row))).andExpect(status().isForbidden());
  }

  private JsonNode data(ResultActions result) throws Exception {
    JsonNode response = json.readTree(result.andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    assertThat(response.path("code").asInt()).as(response.toString()).isZero();
    return response.path("data");
  }
  @Test void finishedPermissionsCannotReadAccessoryEndpoints() throws Exception {
    var user = new CurrentIdentity(1L, 1L, 1L, 1L, "admin", null, null, "隔离测试", "all",
        List.of("OPERATOR"), List.of("admin.finished-stock-management.warehouse.view"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user, null, List.of()));
    mvc.perform(get("/api/admin/accessory-products")).andExpect(status().isForbidden());
    mvc.perform(get("/api/admin/accessory-guide-price-setting")).andExpect(status().isForbidden());
  }

  @Test void matchingIdsNeverMixCommodityRecordsOrGuideSettings() throws Exception {
    identity("all", "selling.view");
    jdbc.update("INSERT INTO finished_products (id,name,status,source_status,total_stock,created_by_account_id) VALUES (99777,'成品隔离标记','warehouse','selling',2,1)");
    jdbc.update("INSERT INTO accessory_products (id,name,status,source_status,total_stock,created_by_account_id) VALUES (99777,'配件隔离标记','warehouse','selling',2,1)");
    assertThat(products.listWithDetails()).extracting(AccessoryProduct::getName)
        .contains("配件隔离标记").doesNotContain("成品隔离标记");
    jdbc.update("INSERT INTO finished_guide_price_settings (id,price_coefficient) VALUES (1,1.23) ON DUPLICATE KEY UPDATE price_coefficient=1.23");
    jdbc.update("INSERT INTO accessory_guide_price_settings (id,price_coefficient) VALUES (1,2.35) ON DUPLICATE KEY UPDATE price_coefficient=2.35");
    fullIdentity("supply-chain");
    mvc.perform(get("/api/admin/accessory-guide-price-setting"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.priceCoefficient").value(2.35));
    assertThat(jdbc.queryForObject("SELECT price_coefficient FROM finished_guide_price_settings WHERE id=1", BigDecimal.class)).isEqualByComparingTo("1.23");
  }
}

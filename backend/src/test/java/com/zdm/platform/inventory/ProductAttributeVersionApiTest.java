package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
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
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class ProductAttributeVersionApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("product_versions_test").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ObjectMapper json;
  @AfterEach void clear() { SecurityContextHolder.clearContext(); }
  private String endpoint(String scope) { return "/api/admin/" + scope + "-products"; }
  private void identity(String client) {
    var user = new CurrentIdentity(1L,1L,1L,1L,client,null,null,"版本测试","all",List.of("OPERATOR"),List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(user,null,List.of()));
  }
  private ObjectNode fixture(String scope) throws Exception {
    identity("supply-chain");
    jdbc.update("INSERT INTO product_categories(id,name,scope,created_by_account_id) VALUES(99010,'版本类目',?,1)",scope);
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO product_attributes(id,scope,name,value_type,attribute_role) VALUES(53,'shared','历史数字','number','product'),(57,'shared','历史销售名称','select','sales')");
    jdbc.update("INSERT INTO category_template_versions(id,category_id,version_no,state,revision,content,created_by_account_id) VALUES(99011,99010,1,'published',2,?,1)","""
        [{"attributeId":53,"name":"历史数字","attributeRole":"product","valueType":"number","requiredFlag":true,"sortOrder":1,"options":[]},
         {"attributeId":57,"name":"历史销售名称","attributeRole":"sales","valueType":"select","requiredFlag":true,"sortOrder":2,"options":[{"value":"旧选项"}]}]
        """);
    var p=(ObjectNode)json.readTree("""
        {"categoryId":99010,"name":"版本商品","detail":"<p>版本资料</p>","status":"warehouse",
         "templateVersionId":99011,"templateRevision":2,"attributeDisplayOrder":{"product":["53"],"sales":["attribute_57"]},
         "attributes":[{"attributeId":53,"attributeName":"历史数字","value":"12"}],
         "variants":[{"variantLabel":"规格","displayMode":"single","salesAttributes":{"attribute_57":"旧选项"},"stock":3}]}
        """);
    for(String type:List.of("image/png","video/webm")) {
      var result=mvc.perform(multipart(endpoint(scope)+"/media").file(new MockMultipartFile("file","fixture",type,new byte[]{1,2,3}))).andExpect(status().isOk()).andReturn();
      p.put(type.startsWith("image")?"mainImageMediaId":"videoMediaId",json.readTree(result.getResponse().getContentAsByteArray()).path("data").path("id").asLong());
    }
    return p;
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void reactivatingKeepsOriginalSkuWhileSourceRejectsRemovingLastSku(String scope) throws Exception {
    var request = fixture(scope);
    var variants = (com.fasterxml.jackson.databind.node.ArrayNode) request.path("variants");
    variants.add(((ObjectNode) variants.get(0)).deepCopy().put("variantLabel", "将删除的规格"));
    var original = create(scope, request);
    long id = original.path("id").asLong();
    var prices = json.createObjectNode();
    var costs = prices.putArray("variants");
    costs.addObject().put("skuId", original.at("/variants/0/id").asLong()).put("costPrice", 10);
    costs.addObject().put("skuId", original.at("/variants/1/id").asLong()).put("costPrice", 11);
    mvc.perform(put(endpoint(scope) + "/{id}/source-costs", id).contentType("application/json")
        .content(json.writeValueAsBytes(prices))).andExpect(status().isOk());
    jdbc.update("UPDATE " + scope + "_products SET first_shelved=TRUE, operations_deleted=FALSE WHERE id=?", id);
    var remove = original.deepCopy();
    var archived = (ObjectNode) ((com.fasterxml.jackson.databind.node.ArrayNode) remove.path("variants")).remove(1);
    long archivedId = archived.path("id").asLong();
    var removed = updateSource(scope, id, remove, 0);
    assertThat(removed.path("specChanges").get(0).path("skuId").asLong()).isEqualTo(archivedId);
    archived.remove("id");
    archived.put("reactivatedFromSkuId", archivedId).put("variantLabel", "重新启用的规格").put("stock", 4).put("costPrice", 19);
    ((com.fasterxml.jackson.databind.node.ArrayNode) removed.path("variants")).add(archived);
    var restored = updateSource(scope, id, removed, 1);
    var restoredSku = restored.path("variants").get(1);
    assertThat(restoredSku.path("id").asLong()).isEqualTo(archivedId);
    assertThat(restoredSku.path("costPrice").decimalValue()).isEqualByComparingTo("11");
    assertThat(restoredSku.path("stock").asInt()).isEqualTo(3);
    assertThat(restored.path("specChanges").size()).isZero();
    assertThat(jdbc.queryForObject("SELECT spec_deleted FROM " + scope + "_product_variants WHERE id=?", Boolean.class, archivedId)).isFalse();
    assertThat(jdbc.queryForObject("SELECT task_state FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND store_id=0 AND sku_id=?",
        String.class, scope, id, archivedId)).isEqualTo("pricing");
    restored.putArray("variants");
    restored.put("expectedSpecRevision", 2);
    mvc.perform(put(endpoint(scope) + "/{id}/edit", id).contentType("application/json").content(json.writeValueAsBytes(restored)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("至少保留一个规格"));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + scope + "_product_variants WHERE " + scope + "_product_id=? AND spec_deleted=FALSE",
        Long.class, id)).isEqualTo(2L);
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void replacingAnUnsavedRemovalUpdatesTheActiveSku(String scope) throws Exception {
    var original = create(scope, fixture(scope));
    long id = original.path("id").asLong();
    jdbc.update("UPDATE " + scope + "_products SET first_shelved=TRUE, operations_deleted=FALSE WHERE id=?", id);
    var draft = (ObjectNode) original.path("variants").get(0);
    long sku = draft.path("id").asLong();
    draft.remove("id");
    draft.put("reactivatedFromSkuId", sku).put("allowOversell", true).put("stock", 4).put("costPrice", 19);
    var updated = updateSource(scope, id, original, 0);
    assertThat(updated.path("variants").get(0).path("id").asLong()).isEqualTo(sku);
    assertThat(updated.path("totalStock").asInt()).isEqualTo(3);
    assertThat(updated.path("specRevision").asLong()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + scope + "_operation_logs WHERE product_id=?"
        + " AND business_client_code='supply-chain' AND operation_type='UPDATE'", Long.class, id)).isEqualTo(1L);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND sku_id=?",
        Long.class, scope, id, sku)).isZero();
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void deletedDraftsSkipRequiredFieldsAndShareTheProductEditLog(String scope) throws Exception {
    var original = create(scope, fixture(scope));
    long id = original.path("id").asLong();
    jdbc.update("UPDATE " + scope + "_products SET first_shelved=TRUE, operations_deleted=FALSE WHERE id=?", id);
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(99014,1,'草稿归档门店','cityPartner','enabled')");
    jdbc.update("INSERT INTO store_" + scope + "_products(edit_version,tenant_id,store_id," + scope
        + "_product_id,selected_by_account_id) VALUES(UUID(),1,99014,?,1)", id);
    var drafts = original.putArray("deletedSpecDrafts");
    drafts.addObject().put("variantLabel", "未填写的删除草稿").put("displayMode", "single");
    drafts.addObject().put("variantLabel", "有数量的删除草稿").put("displayMode", "single").put("stock", 7);
    var saved = updateSource(scope, id, original, 0);
    assertThat(saved.path("specRevision").asLong()).isEqualTo(1L);
    assertThat(saved.path("totalStock").asInt()).isEqualTo(3);
    assertThat(saved.path("variants")).hasSize(1);
    assertThat(saved.path("specChanges")).hasSize(2);
    var deleted = saved.path("specChanges").get(0);
    long sku = deleted.path("skuId").asLong();
    assertThat(deleted.path("state").asText()).isEqualTo("removed");
    assertThat(deleted.path("handled").asBoolean()).isTrue();
    assertThat(deleted.at("/snapshot/variant/costPrice").isNull()).isTrue();
    assertThat(deleted.at("/snapshot/variant/stock").isNull()).isTrue();
    assertThat(saved.path("specChanges").get(1).at("/snapshot/variant/stock").asInt()).isEqualTo(7);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + scope + "_product_variants WHERE "
        + scope + "_product_id=? AND spec_deleted=TRUE AND stock=0", Long.class, id)).isEqualTo(2L);
    var states = jdbc.queryForList("""
        SELECT CONCAT(store_id,':',task_state,':',handled) FROM catalog_spec_tasks
        WHERE product_kind=? AND product_id=? ORDER BY store_id,sku_id
        """, String.class, scope, id);
    assertThat(states).containsExactly("99014:removed:1", "99014:removed:1");
    var storeSnapshot = json.readTree(jdbc.queryForObject("""
        SELECT snapshot FROM catalog_spec_tasks WHERE product_kind=? AND product_id=? AND store_id=99014 AND sku_id=?
        """, String.class, scope, id, sku));
    assertThat(storeSnapshot.path("variant").has("costPrice")).isFalse();

    var logRows = jdbc.queryForList("SELECT change_details FROM " + scope + "_operation_logs WHERE product_id=? "
        + "AND business_client_code='supply-chain' AND operation_type='UPDATE'", String.class, id);
    assertThat(logRows).hasSize(1);
    var log = json.readTree(logRows.getFirst());
    assertThat(log.at("/销售规格/before")).hasSize(1);
    assertThat(log.at("/销售规格/after")).hasSize(3);
    assertThat(log.at("/销售规格/after")).filteredOn(row -> row.path("specRemoval").asText().equals("handled"))
        .extracting(row -> row.path("variantLabel").asText()).containsExactlyInAnyOrder("未填写的删除草稿", "有数量的删除草稿");
    assertThat(log.has("总库存")).isFalse();

    var restored = saved.deepCopy();
    ((com.fasterxml.jackson.databind.node.ArrayNode) restored.path("variants")).addObject()
        .put("variantLabel", "未填写的删除草稿").put("reactivatedFromSkuId", sku)
        .put("displayMode", "single").put("costPrice", 19).put("stock", 4)
        .putObject("salesAttributes").put("attribute_57", "旧选项");
    var active = updateSource(scope, id, restored, 1);
    assertThat(active.path("totalStock").asInt()).isEqualTo(3);
    assertThat(active.path("variants").get(1).path("id").asLong()).isEqualTo(sku);
    assertThat(jdbc.queryForList("""
        SELECT CONCAT(store_id,':',task_state,':',handled) FROM catalog_spec_tasks
        WHERE product_kind=? AND product_id=? AND sku_id=? ORDER BY store_id
        """, String.class, scope, id, sku)).containsExactly("0:pricing:0", "99014:removed:1");
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void initialProductSaveAlsoRetainsDeletedDrafts(String scope) throws Exception {
    var request = fixture(scope);
    request.putArray("deletedSpecDrafts").addObject().put("variantLabel", "新建时删除").put("displayMode", "single");
    var created = create(scope, request);
    long id = created.path("id").asLong();
    assertThat(created.path("variants")).hasSize(1);
    assertThat(created.path("specChanges")).hasSize(1);
    assertThat(created.path("specChanges").get(0).path("handled").asBoolean()).isTrue();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM catalog_spec_tasks WHERE product_kind=? AND product_id=?",
        Long.class, scope, id)).isZero();
    var change = json.readTree(jdbc.queryForObject("SELECT change_details FROM " + scope + "_operation_logs WHERE product_id=? "
        + "AND business_client_code='supply-chain' AND operation_type='CREATE'", String.class, id));
    assertThat(change.at("/销售规格/after")).hasSize(2);
  }

  private ObjectNode updateSource(String scope, long id, ObjectNode request, long revision) throws Exception {
    request.put("expectedSpecRevision", revision);
    var result = mvc.perform(put(endpoint(scope) + "/{id}/edit", id).contentType("application/json").content(json.writeValueAsBytes(request)))
        .andExpect(status().isOk()).andReturn();
    return (ObjectNode) json.readTree(result.getResponse().getContentAsByteArray()).path("data");
  }

  private ObjectNode create(String scope,ObjectNode payload) throws Exception {
    var created = (ObjectNode)json.readTree(mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).path("data");
    int[] quantities = new int[created.path("variants").size()];
    java.util.Arrays.fill(quantities, 3);
    InventoryStockFixtures.receive(mvc, jdbc, scope, created, quantities);
    return created;
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void editAndReadKeepV1AfterV2AndPublishedSortingChange(String scope) throws Exception {
    var request=fixture(scope); ((ObjectNode)request.path("attributes").get(0)).put("value"," 12 ");
    var original=create(scope,request); long id=original.path("id").asLong();
    assertThat(original.path("attributes").get(0).path("value").asText()).isEqualTo("12");
    jdbc.update("INSERT INTO category_template_versions(id,category_id,version_no,state,content,created_by_account_id) VALUES(99012,99010,2,'published','[{\"attributeId\":58,\"name\":\"新字段\",\"attributeRole\":\"sales\"}]',1)");
    jdbc.update("UPDATE category_template_versions SET revision=3,content=JSON_ARRAY(JSON_EXTRACT(content,'$[1]'),JSON_EXTRACT(content,'$[0]')) WHERE id=99011");
    jdbc.update("UPDATE product_attributes SET name='当前新名称',status='disabled' WHERE id=53");
    var edited=(ObjectNode)original.deepCopy();edited.put("name","只改名称");edited.set("attributeTemplateSnapshot",json.readTree("[{\"attributeId\":58}]"));
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(edited)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.templateVersionId").value(99011))
        .andExpect(jsonPath("$.data.templateRevision").value(2))
        .andExpect(jsonPath("$.data.attributeTemplateSnapshot[0].attributeId").value(53))
        .andExpect(jsonPath("$.data.attributes[0].attributeName").value("历史数字"));
    jdbc.update("UPDATE " + scope + "_products SET source_status='selling', operations_deleted=FALSE WHERE id=?", id);
    identity("admin");
    mvc.perform(get(endpoint(scope) + "/{id}", id)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.effectiveStatus").value("selling"))
        .andExpect(jsonPath("$.data.templateVersionId").value(99011));
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void requiresAccessiblePublishedCategoryVersionAndExactRevision(String scope) throws Exception {
    var payload=fixture(scope);payload.put("templateRevision",1);
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isBadRequest());
    payload.put("templateRevision",2).put("templateVersionId",99999);
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isBadRequest());
    jdbc.update("INSERT INTO product_categories(id,name,scope,created_by_account_id) VALUES(99020,'另一类目',?,1)",scope);
    jdbc.update("INSERT INTO category_template_versions(id,category_id,version_no,state,content,created_by_account_id) VALUES(99021,99020,1,'published','[]',1)");
    payload.put("templateVersionId",99021).put("templateRevision",0);
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isBadRequest());
    jdbc.update("UPDATE category_template_versions SET created_by_account_id=2 WHERE id=99011");
    var self = new CurrentIdentity(1L,1L,1L,1L,"supply-chain",null,null,"本人范围","self",List.of("OPERATOR"),List.of("all"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(self,null,List.of()));
    payload.put("templateVersionId",99011).put("templateRevision",2);
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isBadRequest());
    payload.remove("templateVersionId");
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+scope+"_products WHERE category_id=99010",Long.class)).isZero();
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void oldInvalidValuesCanStayButModifiedValuesAndVersionTamperingAreRejected(String scope) throws Exception {
    var original=create(scope,fixture(scope));long id=original.path("id").asLong();
    jdbc.update("UPDATE "+scope+"_product_attribute_entries SET value=' 历史文本 ' WHERE "+scope+"_product_id=?",id);
    ((ObjectNode)original.path("attributes").get(0)).put("value"," 历史文本 ");
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(original))).andExpect(status().isOk());
    original.put("templateVersionId",99012);
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(original))).andExpect(status().isBadRequest());
    original.put("templateVersionId",99011);((ObjectNode)original.path("attributes").get(0)).put("value","新的文本");
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(original))).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT value FROM "+scope+"_product_attribute_entries WHERE "+scope+"_product_id=?",String.class,id)).isEqualTo(" 历史文本 ");
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void newPrecisionRejectsInvalidWritesWithoutChangingHistoricalValuesOrLogs(String scope) throws Exception {
    var request=fixture(scope);
    ((ObjectNode)request.path("attributes").get(0)).put("value","1.234");
    mvc.perform(post(endpoint(scope)).contentType("application/json").content(json.writeValueAsBytes(request)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("历史数字最多输入两位小数"));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+scope+"_products",Long.class)).isZero();
    ((ObjectNode)request.path("attributes").get(0)).put("value","12.50");
    var product=create(scope,request);long id=product.path("id").asLong();
    jdbc.update("UPDATE "+scope+"_product_attribute_entries SET value=' 1.2345 ' WHERE "+scope+"_product_id=?",id);
    ((ObjectNode)product.path("attributes").get(0)).put("value"," 1.2345 ");
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(product)))
        .andExpect(status().isOk());
    long logs=jdbc.queryForObject("SELECT COUNT(*) FROM "+scope+"_operation_logs WHERE product_id=?",Long.class,id);
    ((ObjectNode)product.path("attributes").get(0)).put("value","2.345");
    mvc.perform(put(endpoint(scope)+"/{id}/edit",id).contentType("application/json").content(json.writeValueAsBytes(product)))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("历史数字最多输入两位小数"));
    assertThat(jdbc.queryForObject("SELECT value FROM "+scope+"_product_attribute_entries WHERE "+scope+"_product_id=?",String.class,id)).isEqualTo(" 1.2345 ");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+scope+"_operation_logs WHERE product_id=?",Long.class,id)).isEqualTo(logs);
  }

}

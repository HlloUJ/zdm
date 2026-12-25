package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.reset;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.SpyBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers(disabledWithoutDocker = true)
class ProductAllBatchShelfApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create().withDatabaseName("all_batch_shelf").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry r) {
    r.add("spring.datasource.url", MYSQL::getJdbcUrl); r.add("spring.datasource.username", MYSQL::getUsername); r.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private JdbcTemplate jdbc;
  @Autowired private MockMvc mvc;
  @Autowired private ObjectMapper json;
  @Autowired private OperationsBatchShelfService operations;
  @Autowired private ProductAllBatchShelfService batches;
  @Autowired private StoreFinishedProductService storeFinished;
  @Autowired private StoreAccessoryProductService storeAccessory;
  @Autowired private StorePriceRuleService priceRules;
  @Autowired private com.zdm.platform.media.MediaAssetService media;
  @SpyBean private FinishedProductService finishedProducts;
  @SpyBean private StoreFinishedSalePriceService finishedSalePrices;
  @SpyBean private StoreAccessorySalePriceService accessorySalePrices;
  @Autowired private org.springframework.transaction.PlatformTransactionManager transactions;
  private static final AtomicLong COUNTER = new AtomicLong(10000);
  @BeforeEach void setup() {
    jdbc.update("UPDATE stores SET store_level_id=NULL");
    jdbc.update("DELETE FROM store_levels WHERE remark='历史店铺级别迁移'");
    jdbc.update("INSERT INTO store_levels(id,name,status,sort_order) VALUES(99590,'批量测试级别','enabled',1) ON DUPLICATE KEY UPDATE status='enabled'");
    for (String kind : List.of("finished", "accessory", "slab")) {
      jdbc.update("INSERT INTO " + kind + "_markup_configurations(id,name,store_level_id,price_coefficient,status,legacy_seeded,sort_order) VALUES(99590,'批量测试级别',99590,1.5,'enabled',false,1) ON DUPLICATE KEY UPDATE status='enabled'");
    }
    jdbc.update("INSERT IGNORE INTO slab_varieties(id,name) VALUES(99590,'批量品种')");
    jdbc.update("INSERT IGNORE INTO slab_origins(id,name) VALUES(99590,'批量产地')");
    jdbc.update("INSERT IGNORE INTO slab_textures(id,name) VALUES(99590,'批量纹理')");
    jdbc.update("INSERT IGNORE INTO slab_color_categories(id,name) VALUES(99590,'批量色系分类')");
    jdbc.update("INSERT IGNORE INTO slab_colors(id,category_id,name) VALUES(99590,99590,'批量色系')");
    jdbc.update("INSERT IGNORE INTO slab_grades(id,code,name) VALUES(99590,'BATCH','批量等级')");
    jdbc.update("INSERT IGNORE INTO suppliers(id,name,owner_scope,owner_id,created_by_account_id) VALUES(99090,'批量供应商','platform',0,1)");
    jdbc.update("INSERT IGNORE INTO supplier_supply_type_links(supplier_id,supply_type_id) VALUES(99090,1),(99090,2),(99090,3)");
    jdbc.update("INSERT INTO slab_guide_price_settings(id,price_coefficient) VALUES(1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    for (String kind : List.of("finished", "accessory")) {
      jdbc.update("INSERT IGNORE INTO product_categories(id,name,scope,created_by_account_id) VALUES(?, '批量分类',?,1)", "finished".equals(kind) ? 99091 : 99092, kind);
      jdbc.update("INSERT INTO " + kind + "_guide_price_settings(id,price_coefficient) VALUES(1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    }
  }
  @AfterEach void clear() { reset(finishedProducts, finishedSalePrices, accessorySalePrices); SecurityContextHolder.clearContext(); }
  private String prefix(String resource) { return "admin." + ("slabs".equals(resource) ? "slab-management" : resource.replace("-products", "").equals("finished") ? "finished-stock-management" : "accessory-management"); }
  private String table(String resource) { return "slabs".equals(resource) ? "slab_inventory" : resource.replace('-', '_'); }
  private String logTable(String resource) { return "slabs".equals(resource) ? "slab_operation_logs" : resource.replace("-products", "") + "_operation_logs"; }
  private String logKey(String resource) { return "slabs".equals(resource) ? "slab_id" : "product_id"; }
  private void identity(String client, String scope, List<String> permissions) {
    var actor = new CurrentIdentity(1L,1L,1L,1L,client,null,null,"批量测试",scope,List.of("OPERATOR"),permissions);
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor,null,List.of()));
  }
  private void operator(String resource) { String p=prefix(resource); identity("admin","all",List.of(p+".all.view",p+".warehouse.view",p+".selling.view",p+".batch-shelf")); }
  private long asset(String type) {
    return media.upload(new MockMultipartFile("file", type.startsWith("image") ? "test.png" : "test.webm",type,"fixture-content".getBytes(java.nio.charset.StandardCharsets.UTF_8)),1000000).id();
  }
  private long ready(String resource) throws Exception {
    return ready(resource, 2, false);
  }
  private long ready(String resource, int quantity, boolean allowOversell) throws Exception {
    identity("supply-chain","all",List.of("all"));
    ObjectNode payload=json.createObjectNode();
    payload.put("name","批量测试"+COUNTER.incrementAndGet()).put("supplierId",99090).put("mainImageMediaId",asset("image/png"));
    if ("slabs".equals(resource)) {
      payload.put("blockNo", "HL-BATCH").put("serialNo","BATCH-"+COUNTER.incrementAndGet()).put("scanImageMediaId",asset("image/png")).put("designImageMediaId",asset("image/png"));
      for (String ref : List.of("variety","origin","texture","color","grade")) {
        String t="slab_"+ ("variety".equals(ref) ? "varieties" : ref+"s");
        payload.put(ref+"Id",jdbc.queryForObject("SELECT id FROM "+t+" WHERE status='enabled' ORDER BY id DESC LIMIT 1",Long.class));
      }
      payload.put("lengthMm",3000).put("widthMm",1500).put("thicknessMm",20).put("stock",1);
    } else {
      payload.put("categoryId","finished-products".equals(resource)?99091:99092).put("sku","BATCH-"+COUNTER.incrementAndGet()).put("videoMediaId",asset("video/webm")).put("detail","<p>批量上架资料</p>");
      payload.putArray("attributes"); payload.putArray("markupPrices");
      payload.putArray("variants").addObject().put("variantLabel","单规格").put("displayMode","single").put("stock",quantity).put("allowOversell",allowOversell);
    }
    if (!"slabs".equals(resource)) { com.zdm.platform.support.ProductAttributeVersionFixtures.bind(jdbc,json,payload); }
    var response=mvc.perform(post("/api/admin/"+resource).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isOk()).andReturn().getResponse();
    JsonNode data=json.readTree(response.getContentAsByteArray());
    assertThat(data.path("code").asInt()).as(data.toString()).isZero();
    var product = data.path("data");
    long id = product.path("id").asLong();
    var prices = json.createObjectNode();
    boolean slab = "slabs".equals(resource);
    if (slab) {
      prices.put("costPrice", 10);
    } else {
      prices.putArray("variants").addObject().put("skuId", product.at("/variants/0/id").asLong()).put("costPrice", 10);
    }
    mvc.perform(put("/api/admin/" + resource + "/" + id + (slab ? "/source-cost" : "/source-costs"))
        .contentType("application/json").content(json.writeValueAsBytes(prices))).andExpect(status().isOk());
    var result = batches.shelf(resource, List.of(id), versions(resource, id));
    assertThat(result.successCount()).as(result.toString()).isOne();
    return id;
  }

  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products"})
  void supplyRecoveryCommitsEachDestinationAndChecksActionAndOwnership(String resource) throws Exception {
    long enabled = ready(resource, 0, true), empty = sourceReady(resource), stocked = sourceReady(resource);
    String table = table(resource), prefix = terminalPrefix(resource);
    String path = "/api/admin/" + resource + "/source-recovery";
    assertThat(jdbc.queryForObject("SELECT source_status FROM " + table + " WHERE id=?", String.class, enabled)).isEqualTo("selling");
    jdbc.update("UPDATE " + table + " SET source_status='recycle' WHERE id IN (?,?,?)", enabled, empty, stocked);
    jdbc.update("UPDATE " + table + " SET total_stock=0 WHERE id=?", empty);
    jdbc.update("UPDATE " + resource.replace("-products","_product_variants") + " SET stock=0 WHERE "
        + resource.replace("-products","_product_id") + "=?", empty);
    var request = json.createObjectNode().put("source","recycle").put("target","warehouse");
    request.putArray("ids").add(empty).add(enabled).add(empty).add(stocked).add(999999999L);
    identity("supply-chain","all",List.of(prefix+".recycle.view",prefix+".recycle.restore"));
    var result = json.readTree(mvc.perform(post(path).contentType("application/json").content(json.writeValueAsBytes(request)))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).path("data");
    assertThat(result.path("total").asInt()).isEqualTo(4);
    assertThat(result.path("successCount").asInt()).isEqualTo(2);
    assertThat(result.path("failures").get(0).path("code").asText()).isEqualTo("MOVED_TO_SOLD_OUT");
    assertThat(result.path("failures").get(1).path("code").asText()).isEqualTo("NOT_ACCESSIBLE");
    assertThat(jdbc.queryForObject("SELECT supply_sold_out FROM " + table + " WHERE id=?", Boolean.class, empty)).isTrue();
    jdbc.update("UPDATE " + table + " SET supply_sold_out=TRUE WHERE id IN (?,?)", enabled, stocked);
    request.put("source","soldOut").put("target","selling");
    request.putArray("ids").add(empty).add(enabled).add(stocked);
    identity("supply-chain","all",List.of(prefix+".sold-out.view",prefix+".sold-out.detail",prefix+".warehouse.shelf"));
    mvc.perform(post(path).contentType("application/json").content(json.writeValueAsBytes(request))).andExpect(status().isForbidden());
    identity("supply-chain","all",List.of(prefix+".sold-out.view",prefix+".sold-out.shelf"));
    jdbc.update("UPDATE " + table + " SET detail='' WHERE id=?", stocked);
    var actor = new CurrentIdentity(98L,98L,98L,98L,"supply-chain",null,null,"其他员工","self",
        List.of("OPERATOR"),List.of(prefix+".sold-out.view",prefix+".sold-out.shelf"));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor,null,List.of()));
    var denied = batches.recover(resource, List.of(enabled), "soldOut", "selling");
    assertThat(denied.failures().getFirst().code()).isEqualTo("NOT_ACCESSIBLE");
    identity("supply-chain","all",List.of(prefix+".sold-out.view",prefix+".sold-out.shelf"));
    var shelf = batches.recover(resource, List.of(empty, enabled, stocked), "soldOut", "selling");
    assertThat(shelf.successCount()).isEqualTo(1);
    assertThat(shelf.failures().get(0).reason()).contains("均不允许超卖");
    assertThat(shelf.failures().get(1).reason()).contains("商品信息");
    assertThat(jdbc.queryForObject("SELECT source_status FROM " + table + " WHERE id=?", String.class, enabled)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT total_stock FROM " + table + " WHERE id=?", Integer.class, enabled)).isZero();
    identity("supply-chain","all",List.of(prefix+".sold-out.view",prefix+".sold-out.restore"));
    var restore = batches.recover(resource, List.of(enabled, empty, stocked), "soldOut", "warehouse");
    assertThat(restore.successCount()).isEqualTo(1);
    assertThat(restore.failures().getFirst().reason()).contains("状态已变化");
    assertThat(jdbc.queryForObject("SELECT supply_sold_out FROM " + table + " WHERE id=?", Boolean.class, stocked)).isFalse();
    // A regular edit turning the last oversell permission off is itself allowed at zero.
    identity("supply-chain", "all", List.of("all"));
    var list = json.readTree(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
        .get("/api/admin/" + resource)).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).path("data");
    var row = (ObjectNode) java.util.stream.StreamSupport.stream(list.spliterator(), false)
        .filter(item -> item.path("id").asLong() == enabled).findFirst().orElseThrow();
    assertThat(row.path("effectiveStatus").asText()).isEqualTo("selling");
    row.remove("status");
    ((ObjectNode) row.path("variants").get(0)).put("allowOversell", false);
    var changed = json.readTree(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
        .put("/api/admin/" + resource + "/{id}/edit", enabled).contentType("application/json").content(json.writeValueAsBytes(row)))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).path("data");
    assertThat(changed.path("effectiveStatus").asText()).isEqualTo("soldOut");
  }

  private void storeIdentity(long tenant,long store,List<String> permissions) {
    var actor=new CurrentIdentity(1L,1L,1L,1L,"admin",tenant,store,"门店批量测试","all",List.of("OPERATOR"),permissions);
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor,null,List.of()));
  }
  private long sourceReady(String resource) throws Exception {
    long id=ready(resource);
    jdbc.update("UPDATE "+table(resource)+" SET source_status='warehouse' WHERE "+productKey(resource)+"=?",id);
    return id;
  }
  private long storeReady(String resource) throws Exception {
    String sourceResource=resource.substring(6),kind=sourceResource.replace("-products","");
    long source=ready(sourceResource);
    assertThat(jdbc.queryForObject("SELECT source_status FROM "+table(sourceResource)+" WHERE id=?",String.class,source)).isEqualTo("selling");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,status,store_level_id) VALUES(99591,1,'批量门店','cityPartner','enabled',99590) ON DUPLICATE KEY UPDATE store_level_id=99590");
    storeIdentity(1,99591,List.of("all"));
    long listing="finished".equals(kind)?storeFinished.select(List.of(source)).getFirst().productId():storeAccessory.select(List.of(source)).getFirst().productId();
    long category=COUNTER.incrementAndGet();
    jdbc.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(?,99591,?,?)",category,kind,"批量分类"+category);
    priceRules.savePriceBatch(kind,List.of(category),new java.math.BigDecimal("1.50"));
    long sku=jdbc.queryForObject("SELECT id FROM "+kind+"_product_variants WHERE "+kind+"_product_id=? LIMIT 1",Long.class,source);
    if("finished".equals(kind)) { storeFinished.saveEdit(listing,category,List.of(new StoreFinishedProductService.SalePriceInput(sku,null,"auto",null))); }
    else { storeAccessory.saveEdit(listing,category,List.of(new StoreAccessoryProductService.SalePriceInput(sku,null,"auto",null))); }
    return listing;
  }
  private String terminalPrefix(String resource) { return resource.startsWith("store-")?prefix(resource.substring(6)).replace("admin.","store."):prefix(resource).replace("admin.","supply-chain."); }
  private void batchIdentity(String resource) {
    String p=terminalPrefix(resource);List<String> grants=List.of(p+".all.view",p+".warehouse.view",p+".selling.view",p+".batch-shelf");
    if(resource.startsWith("store-")) { storeIdentity(1,99591,grants); } else { identity("supply-chain","all",grants); }
  }
  private String productKey(String resource) {
    return resource.startsWith("store-") ? resource.substring(6).replace("-products", "_product_id") : "id";
  }
  private java.util.Map<Long,String> versions(String resource, Long... ids) {
    var versions = new java.util.HashMap<Long,String>();
    if (resource.startsWith("store-")) {
      for (var id : ids) {
        var values = jdbc.queryForList("SELECT edit_version FROM " + table(resource)
            + " WHERE store_id=99591 AND " + productKey(resource) + "=?", String.class, id);
        if (!values.isEmpty()) versions.put(id, values.getFirst());
      }
    }
    return versions;
  }
  private long shelfLogs(String resource,long id) {
    boolean store=resource.startsWith("store-");String kind=resource.replace("store-","").replace("-products","");
    String table=store?"store_"+kind+"_operation_logs":logTable(resource),key=store?productKey(resource):logKey(resource);
    return jdbc.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE "+key+"=? AND operation_type='SHELF'"+(store?"":" AND business_client_code='supply-chain'"),Long.class,id);
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs","store-finished-products","store-accessory-products"})
  void allTabContinuesPerProductWithLiveValidationAndOnlySuccessfulLogs(String resource) throws Exception {
    boolean store=resource.startsWith("store-");
    long good=store?storeReady(resource):sourceReady(resource),selling=store?storeReady(resource):sourceReady(resource),bad=store?storeReady(resource):sourceReady(resource),last=store?storeReady(resource):sourceReady(resource);
    String table=table(resource),state=store?"status":"source_status";
    jdbc.update("UPDATE "+table+" SET "+state+"='selling' WHERE "+productKey(resource)+"=?",selling);
    if (store) {
      jdbc.update("UPDATE "+table(resource.substring(6))+" SET operations_deleted=TRUE,status='warehouse' WHERE id=?",good);
      jdbc.update("UPDATE "+table+" SET store_category_id=NULL WHERE "+productKey(resource)+"=?",bad);
    } else {
      jdbc.update("UPDATE "+table+" SET "+("slabs".equals(resource)?"stock":"total_stock")+"=0 WHERE "+productKey(resource)+"=?",bad);
    }
    long goodBefore=shelfLogs(resource,good),sellingBefore=shelfLogs(resource,selling),badBefore=shelfLogs(resource,bad),lastBefore=shelfLogs(resource,last);
    batchIdentity(resource);
    var response=mvc.perform(post("/api/admin/"+resource+"/all-batch-shelf").contentType("application/json").content(json.writeValueAsBytes(java.util.Map.of("ids",List.of(good,selling,bad,last,good), "editVersions",versions(resource,good,selling,bad,last))))).andExpect(status().isOk()).andReturn().getResponse();
    JsonNode result=json.readTree(response.getContentAsByteArray()).path("data");
    assertThat(result.path("total").asInt()).isEqualTo(4);assertThat(result.path("successCount").asInt()).as(result.toString()).isEqualTo(2);assertThat(result.path("failureCount").asInt()).isEqualTo(2);
    assertThat(result.path("failures").toString()).contains("已处于上架状态，不能重复上架");
    assertThat(shelfLogs(resource,good)).isEqualTo(goodBefore+1);assertThat(shelfLogs(resource,last)).isEqualTo(lastBefore+1);
    assertThat(shelfLogs(resource,selling)).isEqualTo(sellingBefore);assertThat(shelfLogs(resource,bad)).isEqualTo(badBefore);
    assertThat(jdbc.queryForObject("SELECT "+state+" FROM "+table+" WHERE "+productKey(resource)+"=?",String.class,bad)).isEqualTo("warehouse");
    if(store) {
      assertThat(result.path("failures").get(0).path("id").asLong()).isEqualTo(selling);
      assertThat(result.path("failures").get(1).path("id").asLong()).isEqualTo(bad);
    } else {
      assertThat(jdbc.queryForObject("SELECT status FROM "+table+" WHERE "+productKey(resource)+"=?",String.class,good)).isEqualTo("warehouse");
    }
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs","store-finished-products","store-accessory-products"})
  void mergedShelfGrantInvokesBatchAndStateViewsAreStillRequired(String resource) throws Exception {
    long id=resource.startsWith("store-")?storeReady(resource):sourceReady(resource);String p=terminalPrefix(resource);
    List<String> noBatch=List.of(p+".warehouse.view",p+".warehouse.shelf");
    if(resource.startsWith("store-")) { storeIdentity(1,99591,noBatch); } else { identity("supply-chain","all",noBatch); }
    assertThat(batches.shelf(resource,List.of(id),versions(resource,id)).successCount()).isEqualTo(1);
    jdbc.update("UPDATE "+table(resource)+" SET "+(resource.startsWith("store-")?"status":"source_status")+"='warehouse' WHERE "+productKey(resource)+"=?",id);
    if(resource.startsWith("store-")) { storeIdentity(1,99591,List.of(p+".batch-shelf")); } else { identity("supply-chain","all",List.of(p+".batch-shelf")); }
    assertThat(batches.shelf(resource,List.of(id),versions(resource,id)).failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    identity("admin","all",List.of("all"));
    mvc.perform(post("/api/admin/"+resource+"/all-batch-shelf").contentType("application/json").content("{\"ids\":["+id+"]}")).andExpect(status().isForbidden());
  }
  @ParameterizedTest @ValueSource(strings={"store-finished-products","store-accessory-products"})
  void storeRequestsCannotCrossStoreOrTenantAndDoNotExposeSourceIds(String resource) throws Exception {
    long id=storeReady(resource);String p=terminalPrefix(resource);
    jdbc.update("INSERT IGNORE INTO accounts(id,phone,display_name,status) VALUES(99593,'15900009999','批量另一租户','enabled')");
    jdbc.update("INSERT IGNORE INTO tenants(id,account_id,status,business_types) VALUES(2,99593,'enabled','cityPartner')");
    jdbc.update("INSERT IGNORE INTO stores(id,tenant_id,name,type,status) VALUES(99592,1,'其他门店','cityPartner','enabled'),(99593,2,'其他租户门店','cityPartner','enabled')");
    for(long store:List.of(99592L,99593L)) {
      storeIdentity(store==99592?1:2,store,List.of(p+".warehouse.view",p+".batch-shelf"));
      var result=batches.shelf(resource,List.of(id),versions(resource,id));assertThat(result.successCount()).isZero();
      assertThat(result.failures().getFirst().id()).isEqualTo(id);assertThat(result.failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    }
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","store-finished-products"})
  void concurrentAllRequestsDoNotShelfOrLogTwice(String resource) throws Exception {
    long id=resource.startsWith("store-")?storeReady(resource):sourceReady(resource);
    long before=shelfLogs(resource,id);batchIdentity(resource);
    var actor=SecurityContextHolder.getContext().getAuthentication();var start=new java.util.concurrent.CountDownLatch(1);
    java.util.concurrent.Callable<OperationsBatchShelfService.Result> action=() -> {
      try { SecurityContextHolder.getContext().setAuthentication(actor);start.await();return batches.shelf(resource,List.of(id),versions(resource,id)); }
      finally { SecurityContextHolder.clearContext(); }
    };
    try(var executor=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
      var first=executor.submit(action);var second=executor.submit(action);start.countDown();
      var a=first.get(10,java.util.concurrent.TimeUnit.SECONDS);var b=second.get(10,java.util.concurrent.TimeUnit.SECONDS);
      assertThat(a.successCount()+b.successCount()).isEqualTo(1);assertThat(a.failureCount()+b.failureCount()).isEqualTo(1);
      assertThat(java.util.stream.Stream.concat(a.failures().stream(),b.failures().stream()).map(OperationsBatchShelfService.Failure::reason))
          .containsExactly("已处于上架状态，不能重复上架");
    }
    assertThat(shelfLogs(resource,id)).isEqualTo(before+1);
  }

  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs","store-finished-products","store-accessory-products"})
  void warehouseOriginalEndpointsAcceptGlobalBatchPermission(String resource) throws Exception {
    boolean store=resource.startsWith("store-");long id=store?storeReady(resource):sourceReady(resource);batchIdentity(resource);
    long before=shelfLogs(resource,id);String path;JsonNode payload;
    if(store) { path="/api/admin/"+resource+"/status/batch";payload=json.valueToTree(java.util.Map.of("ids",List.of(id),"target","selling","editVersions",versions(resource,id))); }
    else if("slabs".equals(resource)) { path="/api/admin/slabs/batch-status";payload=json.valueToTree(java.util.Map.of("ids",List.of(id),"status","selling")); }
    else {
      path="/api/admin/"+resource+"/"+id;
      ObjectNode product=json.valueToTree("finished-products".equals(resource)?finishedProducts.getById(id):jdbc.queryForMap("SELECT * FROM accessory_products WHERE id=?",id));
      product.put("name","原仓库权限验证").put("status","selling");payload=product;
    }
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path).contentType("application/json").content(json.writeValueAsBytes(payload))).andExpect(status().isOk());
    assertThat(shelfLogs(resource,id)).isEqualTo(before+1);
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void sourceAllRejectsRecordsOutsideCreatorDataScope(String resource) throws Exception {
    long id=sourceReady(resource);long before=shelfLogs(resource,id);String p=terminalPrefix(resource);
    jdbc.update("UPDATE "+table(resource)+" SET created_by_account_id=2 WHERE "+productKey(resource)+"=?",id);
    identity("supply-chain","self",List.of(p+".warehouse.view",p+".batch-shelf"));
    var result=batches.shelf(resource,List.of(id),versions(resource,id));assertThat(result.successCount()).isZero();
    assertThat(result.failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    assertThat(shelfLogs(resource,id)).isEqualTo(before);
  }

  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs","store-finished-products","store-accessory-products"})
  void batchDeleteContinuesAfterBadStateWithoutAReasonAndDeduplicates(String resource) throws Exception {
    boolean store=resource.startsWith("store-");
    long first=store?storeReady(resource):sourceReady(resource),bad=store?storeReady(resource):sourceReady(resource),last=store?storeReady(resource):sourceReady(resource);
    String state=store?"status":"source_status";
    jdbc.update("UPDATE "+table(resource)+" SET "+state+"='recycle' WHERE "+productKey(resource)+"=?",bad);
    String p=terminalPrefix(resource);var grants=List.of(p+".warehouse.view",p+".warehouse.delete");
    if(store) { storeIdentity(1,99591,grants); } else { identity("supply-chain","all",grants); }
    var response=mvc.perform(post("/api/admin/"+resource+"/batch-delete").contentType("application/json").content(json.writeValueAsBytes(java.util.Map.of("ids",List.of(first,bad,last,first),"editVersions",versions(resource,first,bad,last))))).andExpect(status().isOk()).andReturn().getResponse();
    JsonNode result=json.readTree(response.getContentAsByteArray()).path("data");
    assertThat(result.path("total").asInt()).isEqualTo(3);
    assertThat(result.path("successCount").asInt()).as(result.toString()).isEqualTo(2);
    assertThat(result.path("failureCount").asInt()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT "+state+" FROM "+table(resource)+" WHERE "+productKey(resource)+"=?",String.class,first)).isEqualTo("recycle");
    assertThat(jdbc.queryForObject("SELECT "+state+" FROM "+table(resource)+" WHERE "+productKey(resource)+"=?",String.class,last)).isEqualTo("recycle");
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void legacyOperationDeleteCannotDeleteSource(String resource) throws Exception {
    long first=ready(resource),selling=ready(resource),last=ready(resource);
    jdbc.update("UPDATE "+table(resource)+" SET status='selling' WHERE "+productKey(resource)+"=?",selling);
    String p=prefix(resource);identity("admin","all",List.of(p+".warehouse.view",p+".selling.view",p+".warehouse.delete"));
    org.assertj.core.api.Assertions.assertThatThrownBy(
        () -> batches.delete(resource,List.of(first,selling,last),versions(resource,first,selling,last)))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    for (long product : List.of(first,selling,last)) {
      assertThat(jdbc.queryForObject("SELECT source_status FROM "+table(resource)+" WHERE id=?",String.class,product)).isEqualTo("selling");
    }
  }
  @ParameterizedTest @ValueSource(strings={"store-finished-products","store-accessory-products"})
  void deleteCannotCrossStoreAndDoesNotExposeSource(String resource) throws Exception {
    long id=storeReady(resource);String p=terminalPrefix(resource);
    jdbc.update("INSERT IGNORE INTO stores(id,tenant_id,name,type,status) VALUES(99592,1,'删除隔离门店','cityPartner','enabled')");
    storeIdentity(1,99592,List.of(p+".warehouse.view",p+".warehouse.delete"));
    var result=batches.delete(resource,List.of(id),versions(resource,id));
    assertThat(result.successCount()).isZero();
    assertThat(result.failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    assertThat(jdbc.queryForObject("SELECT status FROM "+table(resource)+" WHERE "+productKey(resource)+"=?",String.class,id)).isEqualTo("warehouse");
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void deleteRejectsMissingDeleteGrantAndCreatorScope(String resource) throws Exception {
    long id=sourceReady(resource);String p=terminalPrefix(resource);
    identity("supply-chain","all",List.of(p+".warehouse.view",p+".warehouse.shelf"));
    mvc.perform(post("/api/admin/"+resource+"/batch-delete").contentType("application/json").content("{\"ids\":["+id+"]}")).andExpect(status().isForbidden());
    jdbc.update("UPDATE "+table(resource)+" SET created_by_account_id=2 WHERE "+productKey(resource)+"=?",id);
    identity("supply-chain","self",List.of(p+".warehouse.view",p+".warehouse.delete"));
    var result=batches.delete(resource,List.of(id),versions(resource,id));
    assertThat(result.successCount()).isZero();
    assertThat(result.failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    assertThat(jdbc.queryForObject("SELECT source_status FROM "+table(resource)+" WHERE "+productKey(resource)+"=?",String.class,id)).isEqualTo("warehouse");
  }
  @Test void deleteFailureRollsBackStateAndLogsAndContinues() throws Exception {
    long bad=sourceReady("finished-products"),good=sourceReady("finished-products");
    doAnswer(invocation -> { invocation.callRealMethod(); throw new IllegalStateException("模拟删除联动后异常"); }).when(finishedProducts).sourceTransition(org.mockito.ArgumentMatchers.eq(bad),any(),any(),any());
    String p=terminalPrefix("finished-products");identity("supply-chain","all",List.of(p+".warehouse.view",p+".warehouse.delete"));
    long logs=jdbc.queryForObject("SELECT COUNT(*) FROM finished_operation_logs WHERE product_id=?",Long.class,bad);
    var result=batches.delete("finished-products",List.of(bad,good),versions("finished-products",bad,good));
    assertThat(result.successCount()).isEqualTo(1);assertThat(result.failureCount()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT source_status FROM finished_products WHERE id=?",String.class,bad)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM finished_operation_logs WHERE product_id=?",Long.class,bad)).isEqualTo(logs);
  }
  @ParameterizedTest
  @CsvSource({"store-finished-products,false", "store-accessory-products,false",
      "store-finished-products,true", "store-accessory-products,true"})
  void storeBatchKeepsSingleItemLockOrderDuringPriceConfiguration(String resource, boolean deleting) throws Exception {
    long first=storeReady(resource), second=storeReady(resource);
    String kind=resource.substring(6).replace("-products", "");
    String listings="store_"+kind+"_products", prices="store_"+kind+"_sale_prices";
    long category=jdbc.queryForObject("SELECT store_category_id FROM "+listings+" WHERE store_id=99591 AND "+productKey(resource)+"=?",Long.class,first);
    var beforePrice=jdbc.queryForObject("SELECT sale_price FROM "+prices+" WHERE store_id=99591 AND product_id=?",java.math.BigDecimal.class,first);
    long beforeLogs=shelfLogs(resource,first);
    var configurationLocked=new java.util.concurrent.CountDownLatch(1);
    var finishConfiguration=new java.util.concurrent.CountDownLatch(1);
    var batchReachedCategories=new java.util.concurrent.CountDownLatch(1);
    org.mockito.stubbing.Answer<Object> pauseFreeze=invocation -> {
      configurationLocked.countDown();
      assertThat(finishConfiguration.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
      return invocation.callRealMethod();
    };
    doAnswer(pauseFreeze).when(finishedSalePrices).freezeCategories(any(),any());
    doAnswer(pauseFreeze).when(accessorySalePrices).freezeCategories(any(),any());
    var actor=SecurityContextHolder.getContext().getAuthentication();
    try(var executor=java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
      var configuration=executor.submit(() -> {
        SecurityContextHolder.getContext().setAuthentication(actor);
        try { return priceRules.clearPriceBatch(kind,List.of(category)); }
        finally { SecurityContextHolder.clearContext(); }
      });
      try {
        assertThat(configurationLocked.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
        org.mockito.stubbing.Answer<Object> beforeCategoryLock=invocation -> {
          batchReachedCategories.countDown();
          return invocation.callRealMethod();
        };
        doAnswer(beforeCategoryLock).when(finishedSalePrices).lockCategories(any());
        doAnswer(beforeCategoryLock).when(accessorySalePrices).lockCategories(any());
        var change=executor.submit(() -> {
          SecurityContextHolder.getContext().setAuthentication(actor);
          try { return deleting ? batches.delete(resource,List.of(first,second),versions(resource,first,second)) : batches.shelf(resource,List.of(first,second),versions(resource,first,second)); }
          finally { SecurityContextHolder.clearContext(); }
        });
        OperationsBatchShelfService.Result result;
        if (deleting) {
          // Deletion must complete while price configuration still holds its category locks.
          result=change.get(10,java.util.concurrent.TimeUnit.SECONDS);
          assertThat(batchReachedCategories.getCount()).isEqualTo(1);
          finishConfiguration.countDown();
        } else {
          assertThat(batchReachedCategories.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue();
          // A shelving transaction waiting for categories must not already own the listing lock.
          var probe=new org.springframework.transaction.support.TransactionTemplate(transactions);
          Long unlocked=probe.execute(status -> jdbc.queryForObject(
              "SELECT "+productKey(resource)+" FROM "+listings+" WHERE store_id=99591 AND "+productKey(resource)+"=? FOR UPDATE NOWAIT",Long.class,first));
          assertThat(unlocked).isEqualTo(first);
          finishConfiguration.countDown();
          result=change.get(10,java.util.concurrent.TimeUnit.SECONDS);
        }
        configuration.get(10,java.util.concurrent.TimeUnit.SECONDS);
        assertThat(result.total()).isEqualTo(2);
        assertThat(result.successCount()).as(result.toString()).isEqualTo(2);
        assertThat(result.failures()).isEmpty();
        for(long listing : List.of(first,second)) {
          assertThat(jdbc.queryForObject("SELECT status FROM "+listings+" WHERE store_id=99591 AND "+productKey(resource)+"=?",String.class,listing))
              .isEqualTo(deleting ? "recycle" : "selling");
        }
        assertThat(shelfLogs(resource,first)).isEqualTo(beforeLogs+(deleting ? 0 : 1));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_price_rules WHERE store_id=99591 AND kind='price' AND scope=? AND category_id=?",Long.class,kind,category)).isZero();
        assertThat(jdbc.queryForObject("SELECT price_mode FROM "+prices+" WHERE store_id=99591 AND product_id=?",String.class,first)).isEqualTo("auto");
        assertThat(jdbc.queryForObject("SELECT sale_price FROM "+prices+" WHERE store_id=99591 AND product_id=?",java.math.BigDecimal.class,first)).isEqualByComparingTo(beforePrice);
      } finally { finishConfiguration.countDown(); }
    }
  }
  @Test void exceptionAfterSourceShelfRollsBackThatProductAndKeepsFollowingProduct() throws Exception {
    long bad=sourceReady("finished-products"),good=sourceReady("finished-products");long before=shelfLogs("finished-products",bad);
    doAnswer(invocation -> { invocation.callRealMethod(); throw new IllegalStateException("模拟上架后异常"); }).when(finishedProducts).sourceTransition(org.mockito.ArgumentMatchers.eq(bad),any(),any(),any());
    batchIdentity("finished-products");var result=batches.shelf("finished-products",List.of(bad,good),versions("finished-products",bad,good));
    assertThat(result.successCount()).isEqualTo(1);assertThat(result.failureCount()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT source_status FROM finished_products WHERE id=?",String.class,bad)).isEqualTo("warehouse");
    assertThat(shelfLogs("finished-products",bad)).isEqualTo(before);
  }

  @Test
  void supplySlabRecoveryChecksEveryRowAndDoesNotCountSoldOutAsRestored() throws Exception {
    long good = sourceReady("slabs");
    long empty = sourceReady("slabs");
    long other = sourceReady("slabs");
    jdbc.update("UPDATE slab_inventory SET source_status='recycle' WHERE id IN (?,?,?)", good, empty, other);
    jdbc.update("UPDATE slab_inventory SET stock=0 WHERE id=?", empty);
    jdbc.update("UPDATE slab_inventory SET created_by_account_id=2 WHERE id=?", other);
    String endpoint = "/api/admin/slabs/source-recovery";
    String request = json.writeValueAsString(java.util.Map.of("ids", List.of(good, empty, other, good), "allowSoldOut", true));
    identity("admin", "all", List.of("all"));
    mvc.perform(post(endpoint).contentType("application/json").content(request)).andExpect(status().isForbidden());
    String permission = "supply-chain.slab-management.recycle.";
    identity("supply-chain", "self", List.of(permission + "view"));
    mvc.perform(post(endpoint).contentType("application/json").content(request)).andExpect(status().isForbidden());
    identity("supply-chain", "self", List.of(permission + "view", permission + "batch-restore"));
    var stale = mvc.perform(post(endpoint).contentType("application/json")
            .content(json.writeValueAsBytes(java.util.Map.of("ids", List.of(empty), "allowSoldOut", false))))
        .andExpect(status().isOk()).andReturn().getResponse();
    assertThat(json.readTree(stale.getContentAsByteArray()).at("/data/failures/0/code").asText()).isEqualTo("VALIDATION_FAILED");
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=?", String.class, empty)).isEqualTo("recycle");
    var response = mvc.perform(post(endpoint).contentType("application/json").content(request))
        .andExpect(status().isOk()).andReturn().getResponse();
    var result = json.readTree(response.getContentAsByteArray()).path("data");
    assertThat(result.path("total").asInt()).isEqualTo(3);
    assertThat(result.path("successCount").asInt()).isEqualTo(1);
    assertThat(result.path("failureCount").asInt()).isEqualTo(2);
    assertThat(result.at("/failures/0/id").asLong()).isEqualTo(empty);
    assertThat(result.at("/failures/0/code").asText()).isEqualTo("MOVED_TO_SOLD_OUT");
    assertThat(result.at("/failures/1/code").asText()).isEqualTo("NOT_ACCESSIBLE");
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=?", String.class, good)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=?", String.class, other)).isEqualTo("recycle");
    assertThat(jdbc.queryForObject("SELECT source_status FROM slab_inventory WHERE id=? AND stock=0", String.class, empty)).isEqualTo("soldOut");
    var replay = mvc.perform(post(endpoint).contentType("application/json").content(request))
        .andExpect(status().isOk()).andReturn().getResponse();
    assertThat(json.readTree(replay.getContentAsByteArray()).at("/data/successCount").asInt()).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=? AND operation_type='SOLD_OUT' AND before_status='recycle'", Integer.class, empty)).isEqualTo(1);
  }
}

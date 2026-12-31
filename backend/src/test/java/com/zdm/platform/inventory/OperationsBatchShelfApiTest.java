package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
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
class OperationsBatchShelfApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create().withDatabaseName("batch_shelf").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry r) {
    r.add("spring.datasource.url", MYSQL::getJdbcUrl); r.add("spring.datasource.username", MYSQL::getUsername); r.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private JdbcTemplate jdbc;
  @Autowired private MockMvc mvc;
  @Autowired private ObjectMapper json;
  @Autowired private OperationsBatchShelfService batches;
  @Autowired private com.zdm.platform.media.MediaAssetService media;
  @SpyBean private ProductStateActivityService activity;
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
    jdbc.update("INSERT INTO slab_guide_price_settings(id,price_coefficient) VALUES(1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    for (String kind : List.of("finished", "accessory")) {
      jdbc.update("INSERT IGNORE INTO product_categories(id,name,scope,created_by_account_id) VALUES(?, '批量分类',?,1)", "finished".equals(kind) ? 99091 : 99092, kind);
      jdbc.update("INSERT INTO " + kind + "_guide_price_settings(id,price_coefficient) VALUES(1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
    }
  }
  @AfterEach void clear() { reset(activity); SecurityContextHolder.clearContext(); }
  private String prefix(String resource) { return "admin." + ("slabs".equals(resource) ? "slab-management" : resource.replace("-products", "").equals("finished") ? "finished-stock-management" : "accessory-management"); }
  private String table(String resource) { return "slabs".equals(resource) ? "slab_inventory" : resource.replace('-', '_'); }
  private String logTable(String resource) { return "slabs".equals(resource) ? "slab_operation_logs" : resource.replace("-products", "") + "_operation_logs"; }
  private String logKey(String resource) { return "slabs".equals(resource) ? "slab_id" : "product_id"; }
  private void identity(String client, String scope, List<String> permissions) {
    var actor = new CurrentIdentity(1L,1L,1L,1L,client,null,null,"批量测试",scope,List.of("OPERATOR"),permissions);
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(actor,null,List.of()));
  }
  private void operator(String resource) { String p=prefix(resource); identity("admin","all",List.of(p+".all.view",p+".warehouse.view",p+".selling.view",p+".selling.off-shelf")); }
  private long asset(String type) {
    return media.upload(new MockMultipartFile("file", type.startsWith("image") ? "test.png" : "test.webm",type,"fixture-content".getBytes(java.nio.charset.StandardCharsets.UTF_8)),1000000).id();
  }
  private long ready(String resource) throws Exception { return ready(resource, 10); }

  private long ready(String resource, int cost) throws Exception {
    identity("supply-chain","all",List.of("all"));
    ObjectNode payload=json.createObjectNode();
    payload.put("name","批量测试"+COUNTER.incrementAndGet()).put("mainImageMediaId",asset("image/png"));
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
      payload.putArray("variants").addObject().put("variantLabel","单规格").put("displayMode","single").put("stock",2);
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
      prices.put("costPrice", cost);
    } else {
      InventoryStockFixtures.receive(mvc, jdbc, resource.replace("-products", ""), product, 2);
      prices.putArray("variants").addObject().put("skuId", product.at("/variants/0/id").asLong()).put("costPrice", cost);
    }
    mvc.perform(put("/api/admin/" + resource + "/" + id + (slab ? "/source-cost" : "/source-costs"))
        .contentType("application/json").content(json.writeValueAsBytes(prices))).andExpect(status().isOk());
    sourceState(resource, id, "selling");
    return id;
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void supervisionNeverExposesTheSupplyRecycleBinEvenWithAllPermissions(String resource) throws Exception {
    long id=ready(resource);
    jdbc.update("UPDATE "+table(resource)+" SET source_status='recycle' WHERE id=?",id);
    String url="/api/admin/"+resource;
    for (String client : List.of("admin","supply-chain")) {
      identity(client,"all",List.of("all"));
      var response=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(url))
          .andExpect(status().isOk()).andReturn().getResponse();
      var rows=json.readTree(response.getContentAsByteArray()).path("data");
      boolean found=false;
      for (var row : rows) found |= row.path("id").asLong()==id;
      assertThat(found).isEqualTo(client.equals("supply-chain"));
      if (client.equals("admin")) {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(url+"/"+id))
            .andExpect(status().isForbidden());
      }
    }
  }

  @Autowired private ProductLifecycleService lifecycle;
  @Autowired private AccessoryLifecycleService accessoryLifecycle;

  @Autowired private com.zdm.platform.supplier.SupplierService suppliers;
  @Autowired private com.zdm.platform.catalog.ProductCategoryService categories;

  @Test void supplierDeletionIsIndependentOfHeldProductsAndCategoryCount() throws Exception {
    long id=ready("finished-products");
    String name="历史供应商"+COUNTER.incrementAndGet();
    var draft=new com.zdm.platform.supplier.Supplier();
    draft.setName(name); draft.setSupplyTypeIds(List.of(2L)); draft.setStatus("enabled");
    identity("admin","all",List.of("all"));
    long oldSupplier=suppliers.createSupplier(draft).getId();
    long category=COUNTER.incrementAndGet()+770000;
    jdbc.update("INSERT INTO product_categories(id,scope,name,status,created_by_account_id) VALUES(?,'finished',?,'enabled',1)",category,"独立分类"+category);
    jdbc.update("UPDATE finished_products SET category_id=? WHERE id=?",category,id);
    java.util.function.IntSupplier quantity=()->categories.listNewestFirst(List.of("finished")).stream()
        .filter(c->c.getId().equals(category)).findFirst().orElseThrow().getProductCount();
    assertThat(quantity.getAsInt()).isOne();
    assertThat(suppliers.deleteSupplier(oldSupplier)).isTrue();
    jdbc.update("UPDATE finished_products SET status='recycle' WHERE id=?",id);
    assertThat(quantity.getAsInt()).isOne();
    assertThatThrownBy(() -> lifecycle.purgeOperations(ProductLifecycleService.Kind.FINISHED,id))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThat(quantity.getAsInt()).isOne();
    assertThatThrownBy(()->categories.deleteCategory(category)).hasMessageContaining("关联商品");
    identity("supply-chain","all",List.of("all"));
    sourceState("finished-products",id,"offShelf"); sourceState("finished-products",id,"selling");
    assertThat(quantity.getAsInt()).isOne();
    sourceState("finished-products",id,"recycle"); sourceState("finished-products",id,"purged");
    identity("admin","all",List.of("all"));
    assertThat(quantity.getAsInt()).isZero();
    assertThat(suppliers.listSuppliers()).noneMatch(item->item.getId().equals(oldSupplier));
    var replacement=new com.zdm.platform.supplier.Supplier();
    replacement.setName(name); replacement.setStatus("enabled"); replacement.setSupplyTypeIds(List.of(2L));
    assertThat(suppliers.createSupplier(replacement).getId()).isNotEqualTo(oldSupplier);
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/admin/finished-products/"+id))
        .andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM finished_products WHERE id=? AND main_image_media_id IS NOT NULL AND video_media_id IS NOT NULL AND source_status='purged'",Long.class,id)).isOne();
  }

  private void sourceState(String resource,long id,String target) {
    if ("accessory-products".equals(resource)) {
      accessoryLifecycle.sourceTransition(AccessoryLifecycleService.Kind.ACCESSORY,id,target,"价格调整",null);
    } else {
      lifecycle.sourceTransition("slabs".equals(resource) ? ProductLifecycleService.Kind.SLAB : ProductLifecycleService.Kind.FINISHED,id,target,"价格调整",null);
    }
  }

  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void supervisionWithdrawalAndRelistingHaveOnlyOneAuthoritativeHistory(String resource) throws Exception {
    long id = ready(resource);
    String history = "SELECT COUNT(*) FROM " + logTable(resource) + " WHERE " + logKey(resource) + "=?";
    assertThat(jdbc.queryForObject(history+" AND operation_type='SHELF' AND business_client_code='supply-chain'",Long.class,id)).isOne();
    operator(resource);
    assertThatThrownBy(() -> batches.shelf(resource,List.of(id)))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    var result = batches.withdraw(resource,List.of(id,id),"价格调整","重新核价");
    assertThat(result.total()).isOne();
    assertThat(result.successCount()).as(result.toString()).isOne();
    assertThat(jdbc.queryForObject("SELECT source_status FROM "+table(resource)+" WHERE id=?",String.class,id)).isEqualTo("warehouse");
    assertThat(jdbc.queryForObject(history+" AND operation_type='OFF_SHELF' AND business_client_code='supply-chain' AND operator_client_code='admin'",Long.class,id)).isOne();
    identity("supply-chain","all",List.of("all"));
    sourceState(resource,id,"selling");
    assertThat(jdbc.queryForObject(history+" AND operation_type='SHELF' AND business_client_code='supply-chain'",Long.class,id)).isEqualTo(2L);
    assertThat(jdbc.queryForObject(history+" AND business_client_code='admin'",Long.class,id)).isZero();
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void realMixedBatchUsesCurrentSourceAndStateAndContinuesAfterFailure(String resource) throws Exception {
    long first=ready(resource), bad=ready(resource), last=ready(resource);
    sourceState(resource,bad,"offShelf");
    operator(resource);
    var result=batches.withdraw(resource,List.of(first,bad,last,first),"价格调整",null);
    assertThat(result.total()).isEqualTo(3);
    assertThat(result.successCount()).as(result.toString()).isEqualTo(2);
    assertThat(result.failures()).extracting(OperationsBatchShelfService.Failure::id).containsExactly(bad);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+table(resource)+" WHERE id IN (?,?,?) AND source_status='warehouse'",Long.class,first,bad,last)).isEqualTo(3);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+logTable(resource)+" WHERE "+logKey(resource)+" IN (?,?,?) AND operator_client_code='admin' AND operation_type='OFF_SHELF'",Long.class,first,bad,last)).isEqualTo(2);
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void rejectsMissingGrantOtherClientsAndOutOfScopeRecords(String resource) throws Exception {
    long id=ready(resource);String p=prefix(resource);
    identity("admin","all",List.of(p+".warehouse.view",p+".warehouse.edit"));
    mvc.perform(post("/api/admin/"+resource+"/batch-shelf").contentType("application/json").content("{\"ids\":["+id+"]}")).andExpect(status().isForbidden());
    for(String client:List.of("supply-chain","store")) {
      identity(client,"all",List.of("all"));
      mvc.perform(post("/api/admin/"+resource+"/batch-shelf").contentType("application/json").content("{\"ids\":["+id+"]}")).andExpect(status().isForbidden());
    }
    identity("admin","self",List.of(p+".selling.view",p+".selling.off-shelf"));
    jdbc.update("UPDATE "+table(resource)+" SET created_by_account_id=2 WHERE id=?",id);
    var failed=batches.withdraw(resource,List.of(id),"价格调整",null);
    assertThat(failed.failures().getFirst().reason()).isEqualTo("商品不存在或无权操作");
    identity("admin","all",List.of(p+".batch-shelf"));
    assertThatThrownBy(() -> batches.withdraw(resource,List.of(id),"价格调整",null))
        .isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
  }
  @ParameterizedTest @ValueSource(strings={"finished-products","accessory-products","slabs"})
  void manualAmountsSurviveRoundedRatesAndOtherPriceEdits(String resource) throws Exception {
    long id=ready(resource,1300);
    boolean slab=resource.equals("slabs");
    String url="/api/admin/"+resource+"/pricing/"+id;
    if (slab) {
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url+"/batch")
          .contentType("application/json").content("""
             {"mode":"amount","cost":1300,"guide":1500,"levels":{"99590":1500}}
             """)).andExpect(status().isOk());
      assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=? AND store_level_id=99590",
          java.math.BigDecimal.class,id)).isEqualByComparingTo("1500");
      assertThat(jdbc.queryForObject("SELECT guide_price_coefficient FROM slab_inventory WHERE id=?",
          java.math.BigDecimal.class,id)).isEqualByComparingTo("1.15");
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url+"/batch")
          .contentType("application/json").content("""
             {"mode":"coefficient","cost":1300,"guide":1.1538,"levels":{}}
             """)).andExpect(status().isBadRequest());
    }
    for (int edit=0; edit<3; edit++) {
      var response=mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get(url))
          .andExpect(status().isOk()).andReturn().getResponse();
      ObjectNode item=(ObjectNode) json.readTree(response.getContentAsByteArray()).path("data");
      ObjectNode tier=(ObjectNode)item.path("markupPrices").get(0);
      ObjectNode guide=slab?item:(ObjectNode)item.path("guidePrices").get(0);
      String guideAmount=slab?"guidePrice":"price";
      if (edit>0 || slab) {
        assertThat(guide.path(guideAmount).asInt()).isEqualTo(1500);
        assertThat(tier.path("price").asInt()).isEqualTo(edit==2?1495:1500);
        assertThat(tier.path("priceCoefficient").decimalValue()).isEqualByComparingTo("1.15");
      }
      if (edit==2) break;
      if (!slab) item.put("expectedSpecRevision",item.path("specRevision").asLong());
      if (edit==1) {
        tier.remove("priceSource");
        tier.put("priceCoefficient",1.1538).put("price",1499.94);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
            .contentType("application/json").content(json.writeValueAsBytes(item))).andExpect(status().isBadRequest());
        tier.put("priceCoefficient",1.15).put("price",1500);
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
            .contentType("application/json").content(json.writeValueAsBytes(item))).andExpect(status().isOk());
      }
      tier.put("priceSource","manual").put("priceCoefficient",1.15).put("price",edit==0?1500:1495);
      guide.put(slab?"guidePriceSource":"priceSource","manual")
          .put(slab?"guidePriceCoefficient":"priceCoefficient",1.15).put(guideAmount,1500);
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
          .contentType("application/json").content(json.writeValueAsBytes(item))).andExpect(status().isOk());
      tier.put("price",1600);
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
          .contentType("application/json").content(json.writeValueAsBytes(item))).andExpect(status().isBadRequest());
    }
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory","slab"})
  void guideSettingRejectsMoreThanTwoDecimalsAndPreservesPriorConfiguration(String kind) throws Exception {
    identity("supply-chain","all",List.of("all"));
    String url="/api/admin/"+kind+"-guide-price-setting";
    String table=kind+"_guide_price_settings";
    jdbc.update("UPDATE "+table+" SET price_coefficient=1.2345 WHERE id=1");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
        .contentType("application/json").content("{\"priceCoefficient\":1.2375}")).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT price_coefficient FROM "+table+" WHERE id=1",java.math.BigDecimal.class))
        .isEqualByComparingTo("1.2345");
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(url)
        .contentType("application/json").content("{\"priceCoefficient\":1.2300}")).andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT price_coefficient FROM "+table+" WHERE id=1",java.math.BigDecimal.class))
        .isEqualByComparingTo("1.23");
  }

  @Test void slabSheetCanSaveOnlyOneLevelAndCompleteTheGuideLater() throws Exception {
    long id = ready("slabs", 1000);
    String url = "/api/admin/slabs/pricing/{id}";
    String prefix = "supply-chain.slab-pricing.pending.";
    jdbc.update("UPDATE slab_inventory SET guide_price=NULL,guide_price_coefficient=NULL WHERE id=?", id);
    jdbc.update("DELETE FROM slab_prices WHERE slab_id=? AND store_level_id=99590", id);
    String tier = """
        {"costPrice":1000,"markupPrices":[{"storeLevelId":99590,"priceSource":"manual",
         "costPrice":1000,"priceCoefficient":1.25,"price":1250}]}
        """;
    identity("supply-chain", "all", List.of(prefix+"view", prefix+"price"));
    var first = mvc.perform(put(url, id).contentType("application/json").content(tier))
        .andExpect(status().isOk()).andReturn().getResponse();
    var product = json.readTree(first.getContentAsByteArray()).path("data");
    assertThat(product.path("pricingStatus").asText()).isEqualTo("pending");
    assertThat(product.path("guidePrice").isNumber()).isFalse();
    assertThatThrownBy(() -> CatalogPricing.requireReady(jdbc, "slab", id)).hasMessageContaining("指导价");
    String prices = "SELECT * FROM slab_prices WHERE slab_id=? ORDER BY store_level_id";
    var afterLevel = jdbc.queryForList(prices, id);
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=? AND store_level_id=99590 AND price_source='manual'",
        java.math.BigDecimal.class, id)).isEqualByComparingTo("1250");
    String guide = """
        {"costPrice":1000,"guidePriceSource":"auto","guidePriceCoefficient":2,"guidePrice":2000}
        """;
    var second = mvc.perform(put(url, id).contentType("application/json").content(guide))
        .andExpect(status().isOk()).andReturn().getResponse();
    assertThat(json.readTree(second.getContentAsByteArray()).path("data").path("pricingStatus").asText()).isEqualTo("priced");
    CatalogPricing.requireReady(jdbc, "slab", id);
    assertThat(jdbc.queryForList(prices, id)).isEqualTo(afterLevel);
    mvc.perform(put(url, id).contentType("application/json").content(tier)).andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM slab_operation_logs WHERE slab_id=? AND operation_type='PRICE_UPDATE'",
        Long.class, id)).isEqualTo(2L);
  }

  @Test void slabSheetRejectsStaleCostsInvalidPairsAndUnauthorizedWritesAtomically() throws Exception {
    long id = ready("slabs", 1000);
    String url = "/api/admin/slabs/pricing/{id}";
    String prefix = "supply-chain.slab-pricing.all.";
    String guide = """
        {"costPrice":1000,"guidePriceSource":"manual","guidePriceCoefficient":1.25,"guidePrice":1250}
        """.trim();
    identity("supply-chain", "all", List.of(prefix+"view", prefix+"batch-price"));
    mvc.perform(put(url, id).contentType("application/json").content(guide)).andExpect(status().isForbidden());
    identity("supply-chain", "all", List.of(prefix+"view", prefix+"price"));
    var stale = mvc.perform(put(url, id).contentType("application/json").content(guide.replace("1000","999")))
        .andExpect(status().isBadRequest()).andReturn().getResponse();
    assertThat(stale.getHeader("X-Zdm-Operation-Blocked")).isEqualTo("true");
    assertThat(json.readTree(stale.getContentAsByteArray()).path("message").asText()).isEqualTo("成本价已变化，请刷新后重试");
    for (String invalid : List.of(
        """
        {"costPrice":1000,"markupPrices":[]}
        """,
        """
        {"costPrice":1000,"guidePrice":1250}
        """,
        guide.replace("manual", "auto"),
        """
        {"costPrice":1000,"guidePriceSource":"manual","guidePriceCoefficient":1.25,"guidePrice":1250,
         "markupPrices":[{"storeLevelId":99590,"priceSource":"manual","costPrice":1000,"priceCoefficient":1.2,"price":1900}]}
        """)) {
      mvc.perform(put(url, id).contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
    }
    assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=? AND guide_price_source='auto'",
        java.math.BigDecimal.class, id)).isEqualByComparingTo("2000");
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=? AND store_level_id=99590 AND price_source='auto'",
        java.math.BigDecimal.class, id)).isEqualByComparingTo("1500");
  }

  @Test void slabBatchWritesOnlySelectedFieldsAndComputesEachCostSeparately() throws Exception {
    long first=ready("slabs"),second=ready("slabs");
    String path="/api/admin/slabs/pricing/{id}/batch";
    String prefix="supply-chain.slab-pricing.all.";
    for (long id : List.of(first,second)) {
      int cost = id==first ? 1000 : 1200;
      jdbc.update("UPDATE slab_inventory SET cost_price=? WHERE id=?",cost,id);
      lifecycle.reprice(ProductLifecycleService.Kind.SLAB,id);
    }
    String fixed="{\"mode\":\"amount\",\"cost\":1000,\"levels\":{\"99590\":1500}}";
    for (String client : List.of("admin","supply-chain")) {
      identity(client,"all",List.of(prefix+"view",prefix+"price"));
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path,first)
          .contentType("application/json").content(fixed)).andExpect(status().isForbidden());
    }
    identity("supply-chain","all",List.of(prefix+"view",prefix+"batch-price"));
    mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path,second)
        .contentType("application/json").content(fixed)).andExpect(status().isBadRequest());
    for (long id : List.of(first,second)) {
      int cost = id==first ? 1000 : 1200;
      String price = "SELECT price FROM slab_prices WHERE store_level_id=99590 AND slab_id=?";
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path,id)
          .contentType("application/json").content(fixed.replace("1000",Integer.toString(cost)))).andExpect(status().isOk());
      assertThat(jdbc.queryForObject(price,java.math.BigDecimal.class,id)).isEqualByComparingTo("1500");
      assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=? AND guide_price_source='auto'",Integer.class,id)).isEqualTo(cost*2);
      mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(path,id)
          .contentType("application/json").content("{\"mode\":\"coefficient\",\"cost\":"+cost+",\"guide\":1.20,\"levels\":{}}"))
          .andExpect(status().isOk());
      assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=? AND guide_price_source='manual' AND source_status='selling'",Integer.class,id)).isEqualTo(id==first ? 1200 : 1440);
      assertThat(jdbc.queryForObject(price+" AND price_source='manual'",java.math.BigDecimal.class,id)).isEqualByComparingTo("1500");
    }
  }

  @Test void simultaneousRequestsCannotWithdrawOrLogTheSameProductTwice() throws Exception {
    long id = ready("finished-products");
    operator("finished-products");
    var authentication = SecurityContextHolder.getContext().getAuthentication();
    var start = new java.util.concurrent.CountDownLatch(1);
    java.util.concurrent.Callable<OperationsBatchShelfService.Result> action = () -> {
      try {
        SecurityContextHolder.getContext().setAuthentication(authentication);
        start.await();
        return batches.withdraw("finished-products",List.of(id),"价格调整",null);
      } finally { SecurityContextHolder.clearContext(); }
    };
    try (var executor = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
      var first = executor.submit(action); var second = executor.submit(action); start.countDown();
      var a = first.get(10,java.util.concurrent.TimeUnit.SECONDS); var b = second.get(10,java.util.concurrent.TimeUnit.SECONDS);
      assertThat(a.successCount()+b.successCount()).isEqualTo(1);
      assertThat(a.failureCount()+b.failureCount()).isEqualTo(1);
      assertThat(java.util.stream.Stream.concat(a.failures().stream(),b.failures().stream()).map(OperationsBatchShelfService.Failure::reason))
          .containsExactly("当前供应链状态不允许此操作");
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM finished_operation_logs WHERE product_id=? AND business_client_code='supply-chain' AND operator_client_code='admin' AND operation_type='OFF_SHELF'",Long.class,id)).isEqualTo(1L);
  }

  @Test void failingAfterLogWriteRollsBackOnlyThatProduct() throws Exception {
    long bad=ready("finished-products"),good=ready("finished-products");
    doAnswer(invocation -> { invocation.callRealMethod(); throw new IllegalStateException("模拟记录后异常"); })
        .when(activity).record(any(),any(),org.mockito.ArgumentMatchers.eq(bad),any(),any(),any(),any(),any(),any(),any());
    operator("finished-products");
    var result=batches.withdraw("finished-products",List.of(bad,good),"价格调整",null);
    assertThat(result.successCount()).isEqualTo(1); assertThat(result.failureCount()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT source_status FROM finished_products WHERE id=?",String.class,bad)).isEqualTo("selling");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM finished_operation_logs WHERE product_id=? AND business_client_code='supply-chain' AND operator_client_code='admin' AND operation_type='OFF_SHELF'",Long.class,bad)).isZero();
    assertThat(jdbc.queryForObject("SELECT source_status FROM finished_products WHERE id=?",String.class,good)).isEqualTo("warehouse");
  }
}

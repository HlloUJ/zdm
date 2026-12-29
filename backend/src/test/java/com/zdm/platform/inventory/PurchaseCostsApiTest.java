package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
class PurchaseCostsApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("purchase_costs").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private org.mybatis.spring.SqlSessionTemplate sqlSession;
  private static final String API = "/api/admin/purchase-costs/";
  private static final String SLAB = "supply-chain.slab-cost";
  private static final String CHANGE = """
      [{"id":96701,"productId":96701,"costPrice":31.8,"previous":10,"revision":0,"guidePrice":1}]
      """;

  private void as(String client, String scope, String... permissions) {
    var identity = new CurrentIdentity(1L, 1L, 1L, 1L, client, null, null, "采购甲", scope,
        List.of("OPERATOR"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  @AfterEach void clear() { SecurityContextHolder.clearContext(); }

  private void cover() {
    jdbc.update("""
        INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code,status,access_level)
        VALUES(96788,'cost-first','cost-first','image','image/png','supply-chain','active','public'),
              (96789,'cost-other','cost-other','image','image/png','supply-chain','active','public')
        """);
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(96790,'采购测试级别',1)");
  }

  @ParameterizedTest @ValueSource(strings = {"finished","accessory"})
  void eachVariantIsIndependentAndCostsNeverReprice(String kind) throws Exception {
    cover();
    String url = API + kind;
    String prefix = "supply-chain." + ("finished".equals(kind) ? "finished-stock" : kind) + "-cost";
    String parent = kind + "_product_id";
    as("supply-chain", "self", prefix + ".view", prefix + ".save");
    jdbc.update("INSERT INTO " + kind + "_products(id,name,sku,source_status,status,created_by_account_id,total_stock,main_image_media_id)"
        + " VALUES(96700,'首图成本样品','purchase-96700','selling','warehouse',1,3,96788)");
    jdbc.update("INSERT INTO " + kind + "_product_variants(id," + parent + ",variant_label,stock,cost_price,spec_deleted)"
        + " VALUES(96701,96700,'甲',1,10,FALSE),(96702,96700,'乙',1,NULL,FALSE),(96703,96700,'丙',1,100,TRUE)");
    jdbc.update("INSERT INTO " + kind + "_product_guide_prices(" + parent + ",sku_id,variant_label,price_coefficient,cost_price,price,price_source)"
        + " VALUES(96700,96701,'甲',3,10,30,'manual')");
    jdbc.update("INSERT INTO " + kind + "_markup_configurations(id,name,store_level_id,price_coefficient,sort_order)"
        + " VALUES(96790,'采购测试级别',96790,2,1)");
    jdbc.update("INSERT INTO " + kind + "_product_prices(" + parent + ",sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id)"
        + " VALUES(96700,96701,'甲',96790,'采购测试级别',2,10,20,'auto',96790)");
    var pricesBefore = jdbc.queryForMap("SELECT price,price_coefficient,price_source,source_configuration_id,updated_at FROM "
        + kind + "_product_prices WHERE sku_id=96701");
    mvc.perform(get(url).param("keyword","首图成本样品").param("pageSize","1").param("page","2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2))
        .andExpect(jsonPath("$.data.missing").value(1)).andExpect(jsonPath("$.data.records.length()").value(1))
        .andExpect(jsonPath("$.data.photos['96700']").value("/api/open/media/cost-first"))
        .andExpect(jsonPath("$.data.records[0].guidePrice").doesNotExist());
    mvc.perform(get(url).param("keyword","96700").param("missing","true"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.records[0].id").value(96702));
    mvc.perform(put(url).contentType("application/json").content("""
        [{"id":96701,"productId":96700,"costPrice":18.25,"previous":10,"revision":0}]
        """)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(1));
    assertThat(jdbc.queryForObject("SELECT cost_price FROM " + kind + "_product_variants WHERE id=96702", BigDecimal.class)).isNull();
    assertThat(jdbc.queryForObject("SELECT price FROM " + kind + "_product_prices WHERE sku_id=96701", BigDecimal.class)).isEqualByComparingTo("20");
    assertThat(jdbc.queryForObject("SELECT price FROM " + kind + "_product_guide_prices WHERE sku_id=96701", BigDecimal.class)).isEqualByComparingTo("30");
    assertThat(jdbc.queryForMap("SELECT price,price_coefficient,price_source,source_configuration_id,updated_at FROM "
        + kind + "_product_prices WHERE sku_id=96701")).isEqualTo(pricesBefore);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM " + kind + "_product_prices WHERE sku_id=96702", Long.class)).isZero();
    mvc.perform(get(url).param("keyword","96701")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records[0].costPrice").value(18.25))
        .andExpect(jsonPath("$.data.records[0].modifiedBy").value("采购甲"))
        .andExpect(jsonPath("$.data.records[0].modifiedAt").isNotEmpty());
    mvc.perform(put(url).contentType("application/json").content("""
        [{"id":96702,"productId":96700,"costPrice":0,"previous":null,"revision":0}]
        """)).andExpect(status().isOk());
    mvc.perform(get(url).param("keyword","96700").param("missing","true"))
        .andExpect(jsonPath("$.data.missing").value(0)).andExpect(jsonPath("$.data.records").isEmpty());
    mvc.perform(put(url).contentType("application/json").content("""
        [{"id":96703,"productId":96700,"costPrice":1,"previous":100,"revision":0}]
        """)).andExpect(status().isBadRequest());
    mvc.perform(get(API + "slab")).andExpect(status().isForbidden());
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void logEachActualSkuChangeWithSnapshotAndNoSalesFields(String kind) throws Exception {
    cover();
    String prefix = "supply-chain." + ("finished".equals(kind) ? "finished-stock" : kind) + "-cost";
    String url = API + kind, logs = url + "/logs";
    as("supply-chain", "self", prefix + ".view", prefix + ".save");
    jdbc.update("INSERT INTO " + kind + "_products(id,name,sku,source_status,status,created_by_account_id,total_stock,main_image_media_id)"
        + " VALUES(96700,'白色餐桌','purchase-96700','selling','warehouse',1,5,96788)");
    jdbc.update("INSERT INTO " + kind + "_product_variants(id," + kind + "_product_id,variant_label,stock,cost_price,spec_deleted)"
        + " VALUES(96701,96700,'小号',1,10,FALSE),(96702,96700,'大号',1,NULL,FALSE),(96703,96700,'不变',1,15,FALSE)");
    mvc.perform(put(url).contentType("application/json").content("""
        [{"id":96701,"productId":96700,"previous":10,"costPrice":12.35,"revision":0},
         {"id":96702,"productId":96700,"previous":null,"costPrice":0,"revision":0},
         {"id":96703,"productId":96700,"previous":15,"costPrice":15.00,"revision":0}]
        """)).andExpect(status().isOk()).andExpect(jsonPath("$.data").value(2));
    mvc.perform(get(logs)).andExpect(status().isForbidden());
    as("supply-chain","self",prefix + ".view",prefix + ".operation-log.view");
    jdbc.update("UPDATE " + kind + "_products SET name='改名后' WHERE id=96700");
    jdbc.update("UPDATE " + kind + "_product_variants SET variant_label='修改后' WHERE id=96701");
    mvc.perform(get(logs).param("keyword","96700").param("operatorName","采购").param("pageSize","1"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2))
        .andExpect(jsonPath("$.data.records.length()").value(1)).andExpect(jsonPath("$.data.records[0].skuId").value(96702))
        .andExpect(jsonPath("$.data.records[0].operatorName").value("采购甲"))
        .andExpect(jsonPath("$.data.records[0].operatedAt").isNotEmpty())
        .andExpect(jsonPath("$.data.photos['96700']").value("/api/open/media/cost-first"));
    mvc.perform(get(logs).param("keyword","白色").param("pageSize","1").param("page","2"))
        .andExpect(jsonPath("$.data.records[0].name").value("白色餐桌"))
        .andExpect(jsonPath("$.data.records[0].label").value("小号"));
    mvc.perform(get(logs).param("keyword","96701"))
        .andExpect(jsonPath("$.data.total").value(1)).andExpect(jsonPath("$.data.records[0].skuId").value(96701));
    mvc.perform(get(logs).param("operatorName","其他人")).andExpect(jsonPath("$.data.total").value(0));
    long edit = jdbc.queryForObject("SELECT id FROM purchase_cost_logs WHERE sku_id=96701",Long.class);
    long first = jdbc.queryForObject("SELECT id FROM purchase_cost_logs WHERE sku_id=96702",Long.class);
    mvc.perform(get(logs + "/" + edit)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.before").value(10)).andExpect(jsonPath("$.data.after").value(12.35))
        .andExpect(jsonPath("$.data.guidePrice").doesNotExist());
    mvc.perform(get(logs + "/" + first)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.before").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.data.after").value(0));
    as("supply-chain","all",SLAB + ".view",SLAB + ".operation-log.view");
    mvc.perform(get(API + "slab/logs/" + edit)).andExpect(status().isForbidden());
  }

  private void slabs() {
    cover();
    jdbc.update("""
        INSERT INTO slab_inventory(id,name,serial_no,block_no,status,source_status,stock,created_by_account_id,
          cost_price,guide_price,guide_price_coefficient,main_image_media_id,scan_image_media_id) VALUES
        (96701,'采购大板','PC-01','PC-BLOCK','warehouse','warehouse',1,1,10,30,3,96788,96789),
        (96702,'采购大板','PC-02','PC-BLOCK','warehouse','selling',1,2,10,30,3,NULL,96789),
        (96703,'采购大板','PC-03','PC-BLOCK','warehouse','recycle',1,1,10,30,3,NULL,NULL),
        (96704,'采购大板','PC-04','PC-BLOCK','warehouse','selling',0,1,10,30,3,NULL,NULL)
        """);
    jdbc.update("INSERT INTO slab_prices(slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source)"
        + " VALUES(96701,96790,'采购测试级别',2,10,20,'manual')");
  }

  @ParameterizedTest @ValueSource(strings = {"finished", "accessory"})
  void purchaseViewReadsOnlyTheSelectedActiveVariant(String kind) throws Exception {
    cover();
    String permission = "supply-chain." + ("finished".equals(kind) ? "finished-stock" : kind) + "-cost.view";
    String url = API + kind + "/products/96700/items/";
    jdbc.update("INSERT INTO " + kind + "_products(id,name,sku,source_status,status,created_by_account_id,total_stock,main_image_media_id,detail)"
        + " VALUES(96700,'白色餐桌','purchase-96700','selling','warehouse',1,3,96788,'<p>天然石材</p>')");
    jdbc.update("INSERT INTO " + kind + "_product_variants(id," + kind + "_product_id,variant_label,stock,cost_price,spec_deleted,sales_attributes)"
        + " VALUES(96701,96700,'甲',1,10,FALSE,JSON_OBJECT('color','白色')),"
        + " (96702,96700,'乙',1,NULL,FALSE,NULL),(96703,96700,'丙',1,100,TRUE,NULL)");
    as("supply-chain", "self", permission);
    mvc.perform(get(url + "96701")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.product.id").value(96700))
        .andExpect(jsonPath("$.data.product.category").value("未分类"))
        .andExpect(jsonPath("$.data.product.image").value("/api/open/media/cost-first"))
        .andExpect(jsonPath("$.data.product.detail").value("<p>天然石材</p>"))
        .andExpect(jsonPath("$.data.sku.id").value(96701))
        .andExpect(jsonPath("$.data.sku.salesAttributes.color").value("白色"))
        .andExpect(jsonPath("$.data.product.variants").doesNotExist())
        .andExpect(jsonPath("$.data.sku.costPrice").doesNotExist())
        .andExpect(jsonPath("$.data.product.guidePrices").doesNotExist())
        .andExpect(jsonPath("$.data.product.markupPrices").doesNotExist());
    mvc.perform(get(url + "96702")).andExpect(jsonPath("$.data.sku.variantLabel").value("乙"));
    mvc.perform(get(url + "96703")).andExpect(status().isForbidden());
    mvc.perform(get(API + kind + "/products/96702/items/96701")).andExpect(status().isForbidden());
    jdbc.update("UPDATE " + kind + "_products SET created_by_account_id=2 WHERE id=96700");
    mvc.perform(get(url + "96701").param("createdBy","2")).andExpect(status().isForbidden());
    as("supply-chain", "all", permission);
    mvc.perform(get(url + "96701")).andExpect(status().isOk());
    jdbc.update("UPDATE " + kind + "_products SET supply_sold_out=TRUE WHERE id=96700");
    mvc.perform(get(url + "96701")).andExpect(status().isForbidden());
  }

  @Test void slabDetailRequiresCostViewAndTheSameScopeAsTheList() throws Exception {
    slabs();
    String path = API + "slab/products/{productId}/items/{id}";
    as("supply-chain", "self", SLAB + ".view");
    mvc.perform(get(path,96701,96701)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.slab.code").value("PC-01"))
        .andExpect(jsonPath("$.data.slab.blockNo").value("PC-BLOCK"))
        .andExpect(jsonPath("$.data.slab.image").value("/api/open/media/cost-first"))
        .andExpect(jsonPath("$.data.slab.scanImageUrl").value("/api/open/media/cost-other"))
        .andExpect(jsonPath("$.data.slab.costPrice").doesNotExist())
        .andExpect(jsonPath("$.data.slab.guidePrice").doesNotExist())
        .andExpect(jsonPath("$.data.slab.markupPrices").doesNotExist());
    for (long id : List.of(96702L,96703L,96704L,99999L)) {
      mvc.perform(get(path,id,id).param("createdBy","2")).andExpect(status().isForbidden());
    }
    mvc.perform(get(path,96701,96702)).andExpect(status().isForbidden());
    as("supply-chain", "all", SLAB + ".save");
    mvc.perform(get(path,96701,96701)).andExpect(status().isForbidden());
    for (String client : List.of("admin","store")) {
      as(client, "all", SLAB + ".view");
      mvc.perform(get(path,96701,96701)).andExpect(status().isForbidden());
    }
    as("supply-chain", "all", SLAB + ".view");
    mvc.perform(get(path,96702,96702)).andExpect(status().isOk());
    assertThat(jdbc.update("UPDATE media_assets SET access_level='private' WHERE id=96789")).isOne();
    // MockMvc shares this test transaction. A real subsequent request gets a fresh MyBatis session.
    sqlSession.clearCache();
    mvc.perform(get(path,96701,96701)).andExpect(jsonPath("$.data.slab.scanImageUrl").doesNotExist());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM purchase_cost_logs WHERE product_id=96701",Long.class)).isZero();
  }

  @Test void slabRemainsPricedAndRejectsStaleDraft() throws Exception {
    slabs();
    as("supply-chain","self",SLAB + ".view",SLAB + ".save");
    mvc.perform(get(API + "slab").param("keyword","PC-BLOCK").param("createdBy","2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.photos['96701']").value("/api/open/media/cost-first"));
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isOk());
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM purchase_cost_logs WHERE product_id=96701", Long.class)).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=96701",BigDecimal.class)).isEqualByComparingTo("30");
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=96701",BigDecimal.class)).isEqualByComparingTo("20");
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_prices WHERE slab_id=96701",BigDecimal.class)).isEqualByComparingTo("31.8");
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE.replace("96701","96702")))
        .andExpect(status().isBadRequest());
    as("supply-chain","all",SLAB + ".view");
    mvc.perform(get(API + "slab").param("keyword","PC-02")).andExpect(jsonPath("$.data.photos").isEmpty());
  }

  @Test void slabCostHistoryChecksScopeBoundariesAndLocalDate() throws Exception {
    slabs();
    String logs = API + "slab/logs";
    String read = SLAB + ".operation-log.view";
    as("supply-chain","all",SLAB + ".view",SLAB + ".save",read);
    mvc.perform(get(logs)).andExpect(jsonPath("$.data.total").value(0));
    jdbc.update("UPDATE slab_inventory SET length_mm=3200,width_mm=1600,thickness_mm=18.5 WHERE id=96701");
    for (String id : List.of("96701","96702")) {
      mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE.replace("96701",id)))
          .andExpect(status().isOk());
    }
    jdbc.update("UPDATE purchase_cost_logs SET operated_at='2026-12-25 16:00:00' WHERE product_id=96701");
    jdbc.update("UPDATE purchase_cost_logs SET operated_at='2026-12-26 16:00:00' WHERE product_id=96702");
    long mine = jdbc.queryForObject("SELECT id FROM purchase_cost_logs WHERE product_id=96701",Long.class);
    long other = jdbc.queryForObject("SELECT id FROM purchase_cost_logs WHERE product_id=96702",Long.class);
    mvc.perform(get(logs).param("startDate","2026-12-26").param("endDate","2026-12-26"))
        .andExpect(jsonPath("$.data.total").value(1)).andExpect(jsonPath("$.data.records[0].serialNo").value("PC-01"))
        .andExpect(jsonPath("$.data.records[0].label").value("3200 × 1600 × 18.5 mm"))
        .andExpect(jsonPath("$.data.photos['96701']").value("/api/open/media/cost-first"));
    mvc.perform(get(logs).param("startDate","2026-12-27").param("endDate","2026-12-26"))
        .andExpect(status().isBadRequest());
    mvc.perform(get(logs).param("keyword","PC-02")).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.photos").isEmpty());
    as("supply-chain","self",SLAB + ".view",read);
    mvc.perform(get(logs).param("createdBy","2")).andExpect(jsonPath("$.data.total").value(1));
    mvc.perform(get(logs + "/" + other)).andExpect(status().isForbidden());
    mvc.perform(get(logs + "/" + mine)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.before").value(10)).andExpect(jsonPath("$.data.after").value(31.8));
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isForbidden());
    for (String grant : List.of(SLAB + ".view", read, "supply-chain.slab-pricing.operation-log.view")) {
      as("supply-chain","all",grant);
      mvc.perform(get(logs)).andExpect(status().isForbidden());
      mvc.perform(get(logs + "/" + mine)).andExpect(status().isForbidden());
    }
    for (String client : List.of("admin","store","supplier")) {
      as(client,"all","all");
      mvc.perform(get(logs)).andExpect(status().isForbidden());
      mvc.perform(get(logs + "/" + mine)).andExpect(status().isForbidden());
    }
  }

  @Test void viewDoesNotGrantSavingAndNeitherGrantsPricing() throws Exception {
    for (var client : List.of("admin","store","supplier")) {
      as(client,"all","all");
      mvc.perform(get(API + "slab")).andExpect(status().isForbidden());
      mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isForbidden());
    }
    as("supply-chain","all","supply-chain.slab-pricing.all.view","supply-chain.slab-pricing.all.price");
    mvc.perform(get(API + "slab")).andExpect(status().isForbidden());
    as("supply-chain","all",SLAB + ".view");
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isForbidden());
    as("supply-chain","",SLAB + ".view",SLAB + ".save");
    mvc.perform(get(API + "slab")).andExpect(status().isForbidden());
    as("supply-chain","all",SLAB + ".view",SLAB + ".save");
    mvc.perform(put("/api/admin/slabs/96701/source-cost").contentType("application/json").content("{\"costPrice\":1}"))
        .andExpect(status().isForbidden());
  }

  @Test
  @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
  void oneStaleRowRollsBackEarlierRows() throws Exception {
    as("supply-chain","all",SLAB + ".view",SLAB + ".save");
    jdbc.update("""
        INSERT INTO slab_inventory(id,name,serial_no,status,source_status,stock,cost_price) VALUES
        (96801,'并发测试甲','TX-01','warehouse','warehouse',1,10),
        (96802,'并发测试乙','TX-02','warehouse','warehouse',1,21)
        """);
    mvc.perform(put(API + "slab").contentType("application/json").content("""
        [{"id":96801,"productId":96801,"previous":10,"costPrice":11,"revision":0},
         {"id":96802,"productId":96802,"previous":20,"costPrice":22,"revision":0}]
        """)).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=96801", BigDecimal.class)).isEqualByComparingTo("10");
    assertThat(jdbc.queryForObject("SELECT cost_revision FROM slab_inventory WHERE id=96801", Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM purchase_cost_logs WHERE product_id IN (96801,96802)", Long.class)).isZero();
  }

  @Test void invalidAmountsAndDuplicatesAreRejected() throws Exception {
    slabs();
    as("supply-chain","all",SLAB + ".view",SLAB + ".save");
    for (String bad : List.of("null", "-0.01", "0.001", "1000000000")) {
      mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE.replace("31.8",bad)))
          .andExpect(status().isBadRequest());
    }
    mvc.perform(put(API + "slab").contentType("application/json").content("""
        [{"id":96701,"productId":96701,"previous":10,"costPrice":20,"revision":0},
         {"id":96701,"productId":96701,"previous":10,"costPrice":25,"revision":0}]
        """)).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_inventory WHERE id=96701",BigDecimal.class)).isEqualByComparingTo("10");
  }
}

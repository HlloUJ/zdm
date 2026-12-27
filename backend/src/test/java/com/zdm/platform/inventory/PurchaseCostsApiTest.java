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

  @Test void slabRemainsPricedAndRejectsStaleDraft() throws Exception {
    slabs();
    as("supply-chain","self",SLAB + ".view",SLAB + ".save");
    mvc.perform(get(API + "slab").param("keyword","PC-BLOCK").param("createdBy","2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.photos['96701']").value("/api/open/media/cost-first"));
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isOk());
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE)).andExpect(status().isBadRequest());
    assertThat(jdbc.queryForObject("SELECT guide_price FROM slab_inventory WHERE id=96701",BigDecimal.class)).isEqualByComparingTo("30");
    assertThat(jdbc.queryForObject("SELECT price FROM slab_prices WHERE slab_id=96701",BigDecimal.class)).isEqualByComparingTo("20");
    assertThat(jdbc.queryForObject("SELECT cost_price FROM slab_prices WHERE slab_id=96701",BigDecimal.class)).isEqualByComparingTo("31.8");
    mvc.perform(put(API + "slab").contentType("application/json").content(CHANGE.replace("96701","96702")))
        .andExpect(status().isBadRequest());
    as("supply-chain","all",SLAB + ".view");
    mvc.perform(get(API + "slab").param("keyword","PC-02")).andExpect(jsonPath("$.data.photos").isEmpty());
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

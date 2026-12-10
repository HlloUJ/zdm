package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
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
  @DynamicPropertySource static void datasource(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url",MYSQL::getJdbcUrl);registry.add("spring.datasource.username",MYSQL::getUsername);registry.add("spring.datasource.password",MYSQL::getPassword);
  }
  @AfterEach void clear(){SecurityContextHolder.clearContext();}
  private void identity(String... permissions){var identity=new CurrentIdentity(1L,1L,1L,null,"admin",1L,69901L,"选品员工","self",List.of("STORE_ADMIN"),List.of(permissions));SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity,null,List.of()));}

  @Test void authenticatedCatalogUsesRealPricesAndJoinCreatesOneWarehouseSnapshotAndLog() throws Exception {
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(69901,'选品级别',1)");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(69901,1,'选品门店','cityPartner',69901,'enabled')");
    jdbc.update("INSERT INTO finished_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(69901,'真实选品商品','center-real',5,'selling','selling',FALSE)");
    jdbc.update("INSERT INTO finished_product_variants(id,finished_product_id,variant_label,stock,cost_price) VALUES(69901,69901,'白色',5,17)");
    jdbc.update("INSERT INTO finished_product_prices(finished_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source) VALUES(69901,69901,'白色',69901,'选品级别',1,17,100,'manual')");
    jdbc.update("INSERT INTO finished_product_guide_prices(finished_product_id,sku_id,variant_label,price_coefficient,cost_price,price) VALUES(69901,69901,'白色',1,17,300)");
    jdbc.update("INSERT INTO accessory_products(id,name,sku,total_stock,status,source_status,operations_deleted) VALUES(69901,'只读配件','center-accessory',0,'selling','soldOut',FALSE)");
    identity();mvc.perform(get("/api/admin/store-product-center/context")).andExpect(status().isForbidden());
    identity(StoreSelectionCatalog.FINISHED_PERMISSION);
    mvc.perform(get("/api/admin/store-product-center/context")).andExpect(status().isOk()).andExpect(jsonPath("$.data.key").value("1:69901:1")).andExpect(jsonPath("$.data.maintain.accessory").value(false));
    mvc.perform(get("/api/admin/store-product-center/products/accessory/69901").param("context","1:69901:1")).andExpect(status().isOk()).andExpect(jsonPath("$.data.product.soldOut").value(true));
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

  @Test void basketReadsLiveOperationsStateMediaAndTierPriceAndJoinsEachItemIndependently() throws Exception {
    long storeId = 69761L;
    String context = "1:69761:1";
    String base = "/api/admin/store-product-center";
    String image = "10000000-0000-0000-0000-000000069761";
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(69761,'选品清单级别',1),(69762,'其他级别',2)");
    jdbc.update("INSERT INTO stores(id,tenant_id,name,type,store_level_id,status) VALUES(?,1,'清单测试店','cityPartner',?,'enabled')", storeId, storeId);
    jdbc.update("INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code,status)"
        + " VALUES(69761,?,'selection-basket-test','image','image/png','ADMIN','confirmed')", image);
    var identity = new CurrentIdentity(1L,1L,1L,null,"admin",1L,storeId,"选品员工","self",
        List.of("STORE_ADMIN"),List.of(StoreSelectionCatalog.FINISHED_PERMISSION,StoreSelectionCatalog.ACCESSORY_PERMISSION));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity,null,List.of()));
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
      }
    }
    jdbc.update("UPDATE media_assets SET access_level='private' WHERE id=69761");
    assertThat(scopedBasketRow(base,context,"finished",69761).path("imageUrl").isNull()).isTrue();
    jdbc.update("UPDATE media_assets SET access_level='public',status='deleted' WHERE id=69761");
    assertThat(scopedBasketRow(base,context,"accessory",69761).path("imageUrl").isNull()).isTrue();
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
  }

  private com.fasterxml.jackson.databind.JsonNode scopedBasketRow(String base, String context, String type, long id) throws Exception {
    var response = mvc.perform(get(base + "/selection").param("context",context).param("type",type))
        .andExpect(status().isOk()).andReturn().getResponse();
    var records = new com.fasterxml.jackson.databind.ObjectMapper().readTree(response.getContentAsByteArray()).at("/data/page/records");
    for (var row : records) { if (row.path("id").asLong() == id) return row; }
    throw new AssertionError("清单缺少商品 " + id);
  }
}

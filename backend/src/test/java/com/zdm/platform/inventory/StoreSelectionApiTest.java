package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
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
  @Autowired private CatalogSpecChanges specChanges;
  @Autowired private PlatformTransactionManager transactions;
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
    jdbc.update("INSERT INTO " + kind.products() + "(id,name,sku,total_stock,status,source_status,operations_deleted)"
        + " VALUES(?,?,?,5,'selling','selling',FALSE)", id, name, name);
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
    mvc.perform(list).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records[0].priceMax").value(100))
        .andExpect(jsonPath("$.data.records[0].canAdd").value(true));
    mvc.perform(detail).andExpect(status().isOk())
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
        .andExpect(jsonPath("$.data.records[0].canAdd").value(false));
    mvc.perform(detail).andExpect(status().isOk());
    mvc.perform(post(base + "/selection").contentType("application/json")
        .content("""
            {"context":"%s","type":"%s","productId":%d}
            """.formatted(context, type, id))).andExpect(status().isBadRequest());

    jdbc.update("UPDATE " + kind.products() + " SET source_status='selling',total_stock=0 WHERE id=?", id);
    mvc.perform(list).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    mvc.perform(detail).andExpect(status().isBadRequest());
  }
}

package com.zdm.platform.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.storeexit.StoreExitCoverage;
import com.zdm.platform.storeexit.StoreExitRegistry;
import com.zdm.platform.storeexit.StoreExitScope;
import com.zdm.platform.support.MySqlTestDatabase;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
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
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc(addFilters = false)
@Testcontainers(disabledWithoutDocker = true)
class StoreSalesOrderApiTest extends SpringContainerTestSupport {
  private static final String BASE = "/api/store/sales-orders";
  private static final long STORE = 96001L;
  private static final long OTHER_STORE = 96002L;
  private static final long ACTOR = 96001L;
  private static final long COWORKER = 96002L;
  private static final String PENDING = "store.order-management.sales.pending.view";
  private static final String CREATE = "store.order-management.sales.pending.create";
  private static final String SHIPPED = "store.order-management.sales.shipped.view";
  @Container private static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create()
      .withDatabaseName("sales_order_test").withUsername("test").withPassword("test");

  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }

  @Autowired private org.mybatis.spring.SqlSessionTemplate sqlSession;
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private StoreExitCoverage exitCoverage;
  @Autowired private StoreExitRegistry exitModules;

  @BeforeEach void prepare() {
    jdbc.update("""
        INSERT IGNORE INTO stores(id,tenant_id,name,type) VALUES
        (96001,1,'销售订单测试门店','cityPartner'),(96002,1,'销售订单另一门店','cityPartner'),
        (96003,1,'销售订单供应商门店','slabSupplier')
        """);
    jdbc.update("UPDATE stores SET status='enabled' WHERE id BETWEEN 96001 AND 96003");
    jdbc.update("INSERT INTO accounts(id,phone,display_name,status) VALUES (96001,'13996000001','导购','enabled')");
    identity(STORE, "admin", "all", "all");
  }

  @AfterEach void clearFixtures() {
    SecurityContextHolder.clearContext();
    jdbc.update("""
        DELETE r FROM media_references r JOIN store_sales_orders o ON o.id=r.business_id
        WHERE r.business_domain='STORE_SALES_ORDER_IMAGE' AND o.cashier_request_id IS NOT NULL
        """);
    jdbc.update("DELETE l FROM store_sales_order_lines l JOIN store_sales_orders o ON o.id=l.order_id WHERE o.cashier_request_id IS NOT NULL");
    jdbc.update("DELETE FROM store_sales_orders WHERE cashier_request_id IS NOT NULL");
    jdbc.update("DELETE FROM media_references WHERE business_domain='STORE_RECEIPT_PROOF' AND store_id=96001");
    jdbc.update("DELETE FROM store_sales_order_receipts WHERE order_id BETWEEN 960001 AND 960005");
    jdbc.update("DELETE FROM store_payment_names WHERE id BETWEEN 97001 AND 97004");
    jdbc.update("DELETE FROM store_sales_order_lines WHERE order_id BETWEEN 960001 AND 960005");
    jdbc.update("DELETE FROM store_sales_orders WHERE id BETWEEN 960001 AND 960005");
    jdbc.update("DELETE FROM store_customers WHERE store_id IN (96001,96002) AND owner_account_id=96001");
    jdbc.update("DELETE FROM accounts WHERE id=96001");
  }

  private void identity(Long store, String client, String dataScope, String... permissions) {
    var identity = new CurrentIdentity(null, ACTOR, null, null, client, 1L, store, "导购", dataScope,
        List.of(), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  private void order(long id, long store, long owner, String number, String orderStatus, String date, int received) {
    jdbc.update("""
        INSERT INTO store_sales_orders(
          id,tenant_id,store_id,owner_account_id,order_no,status,customer_name,customer_phone,
          owner_name,creator_name,created_at,status_at,total_amount,net_received_amount,due_date
        ) VALUES (?,1,?,?,?,?, '张三','13811112222',?,'建单人',?,?,100,?,'2020-01-01')
        """, id + 960000L, store, owner, number, orderStatus, "导购 " + owner, date, date, received);
  }

  private void line(long orderId, int shipped, int reserved) {
    jdbc.update("""
        INSERT INTO store_sales_order_lines(order_id,sku,product_name,specification,unit,unit_price,line_amount,
          quantity,cancelled_quantity,shipped_quantity,reserved_quantity)
        VALUES (?,'SKU-1','商品快照','L','件',50,100,3,1,?,?)
        """, orderId + 960000L, shipped, reserved);
  }

  @Test void detailRequiresCurrentStatusViewDetailAndStoreOwnerScope() throws Exception {
    order(1, STORE, ACTOR, "XS-OWN", "pending", "2026-10-11 08:00:00", 0);
    order(2, STORE, COWORKER, "XS-OTHER", "pending", "2026-10-11 08:00:00", 0);
    order(3, OTHER_STORE, ACTOR, "XS-STORE", "pending", "2026-10-11 08:00:00", 0);
    jdbc.update("UPDATE store_sales_orders SET recipient_name='李四',recipient_phone='13812345678',"
        + "delivery_region='杭州',delivery_detail='西湖路 1 号',order_note='先电话联系' WHERE id=960001");
    String path = BASE + "/960001/detail";
    String detail = "store.order-management.sales.pending.detail";
    identity(STORE, "admin", "self", PENDING, detail);
    mvc.perform(get(path).param("status", "pending")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.id").value("960001"))
        .andExpect(jsonPath("$.data.recipientName").value("李四"))
        .andExpect(jsonPath("$.data.recipientPhone").value("138****5678"))
        .andExpect(jsonPath("$.data.deliveryRegion").value("杭州"))
        .andExpect(jsonPath("$.data.deliveryDetail").value("西湖路 1 号"))
        .andExpect(jsonPath("$.data.note").value("先电话联系"));
    mvc.perform(get(BASE + "/960002/detail").param("status", "pending")).andExpect(status().isForbidden());
    identity(STORE, "admin", "all", PENDING);
    mvc.perform(get(path).param("status", "pending")).andExpect(status().isForbidden());
    identity(STORE, "admin", "all", detail);
    mvc.perform(get(path).param("status", "pending")).andExpect(status().isForbidden());
    identity(STORE, "admin", "all", "all");
    mvc.perform(get(path).param("status", "confirmed")).andExpect(status().isForbidden());
    mvc.perform(get(BASE + "/960003/detail").param("status", "pending")).andExpect(status().isForbidden());
    mvc.perform(get(BASE + "/960002/detail").param("status", "pending")).andExpect(status().isOk());
  }

  @Test void emptyDatabaseHasFiveZeroCountsAndRejectsOrdersWithoutProducts() throws Exception {
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_order_lines", Long.class));
    mvc.perform(get(BASE)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("pending"))
        .andExpect(jsonPath("$.data.statuses.length()").value(5))
        .andExpect(jsonPath("$.data.statuses[0].count").value(0))
        .andExpect(jsonPath("$.data.items").isEmpty())
        .andExpect(jsonPath("$.data.total").value(0))
        .andExpect(jsonPath("$.data.owners").isEmpty());
    mvc.perform(post(BASE).contentType("application/json")
        .content(cashierOrder("1:96001:96001", ""))).andExpect(status().isBadRequest());
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
  }

  @Test void cashierOwnersRequireCreatePermissionAndCurrentStoreContext() throws Exception {
    String path = BASE + "/cashier/owners";
    identity(STORE, "admin", "all", PENDING);
    mvc.perform(get(path).param("context", "1:96001:96001")).andExpect(status().isForbidden());
    identity(STORE, "admin", "self", CREATE);
    mvc.perform(get(path).param("context", "1:96002:96001")).andExpect(status().isForbidden());
    identity(STORE, "supply-chain", "all", "all");
    mvc.perform(get(path).param("context", "1:96001:96001")).andExpect(status().isForbidden());
  }

  @Test void cashierAssignsOnlyStoreStaffAndPreservesCreatorAndOwnerScope() throws Exception {
    String context = "1:96001:96001";
    identity(STORE, "admin", "self", CREATE, PENDING);
    String input = cashierOrder(context, """
        {"name":"样品","specification":"白色","cents":500,"quantity":1}
        """).replace("\"ownerAccountId\":96001", "\"ownerAccountId\":96002");
    jdbc.update("""
        INSERT INTO accounts(id,phone,display_name,status) VALUES
        (96002,'13996000002','同店导购','enabled'),(96003,'13996000003','外店导购','enabled'),
        (96004,'13996000004','其他终端','enabled'),(96005,'13996000005','新员工','enabled')
        """);
    try {
      jdbc.update("""
          INSERT INTO employees(id,account_id,tenant_id,store_id,client_code,status,data_permission,created_by_account_id)
          VALUES (96002,96002,1,96001,'admin','enabled','self',1),
                 (96003,96003,1,96002,'admin','enabled','all',1),
                 (96004,96004,NULL,NULL,'supply-chain','enabled','all',1),
                 (96005,96005,1,96001,'admin','disabled','self',1)
          """);
      mvc.perform(get(BASE + "/cashier/owners").param("context", context))
          .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
          .andExpect(jsonPath("$.data[0].id").value("96002"))
          .andExpect(jsonPath("$.data[0].name").value("同店导购"))
          .andExpect(jsonPath("$.data[*].phone").isEmpty());
      for (String invalid : List.of("96003", "96004", "96005", "99999")) {
        mvc.perform(post(BASE).contentType("application/json").content(input.replace("96002", invalid)))
            .andExpect(status().isBadRequest());
      }
      jdbc.update("UPDATE employees SET status='disabled' WHERE id=96002");
      mvc.perform(get(BASE + "/cashier/owners").param("context", context))
          .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
      mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isBadRequest());
      jdbc.update("UPDATE employees SET status='enabled', store_id=96002 WHERE id=96002");
      mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isBadRequest());
      assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
      jdbc.update("UPDATE employees SET store_id=96001 WHERE id=96002");
      jdbc.update("UPDATE employees SET status='enabled' WHERE id=96005");
      mvc.perform(get(BASE + "/cashier/owners").param("context", context))
          .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2));
      jdbc.update("DELETE FROM employees WHERE id=96005");
      mvc.perform(get(BASE + "/cashier/owners").param("context", context))
          .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(1))
          .andExpect(jsonPath("$.data[0].id").value("96002"));
      mvc.perform(post(BASE).contentType("application/json").content(input.replace("96002", "96005")))
          .andExpect(status().isBadRequest());
      mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
      jdbc.update("UPDATE accounts SET display_name='变更后' WHERE id=96002");
      mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
      var row = jdbc.queryForMap("SELECT owner_account_id,owner_name,created_by_account_id,creator_name FROM store_sales_orders");
      assertEquals(COWORKER, row.get("owner_account_id"));
      assertEquals("同店导购", row.get("owner_name"));
      assertEquals(ACTOR, row.get("created_by_account_id"));
      assertEquals("导购", row.get("creator_name"));
      mvc.perform(get(BASE)).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
      identity(STORE, "admin", "all", PENDING);
      mvc.perform(get(BASE).param("owner", "96002")).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.items[0].ownerName").value("同店导购"))
          .andExpect(jsonPath("$.data.items[0].creator").value("导购"));
    } finally {
      jdbc.update("DELETE FROM store_customers WHERE store_id=96001 AND owner_account_id=96002");
      jdbc.update("DELETE FROM employees WHERE id BETWEEN 96002 AND 96005");
      jdbc.update("DELETE FROM accounts WHERE id BETWEEN 96002 AND 96005");
    }
  }

  @Test void cashierCreatesOnePendingOrderWithSnapshotsAuditFieldsAndDefaultOwner() throws Exception {
    identity(STORE, "admin", "self", CREATE, PENDING);
    String input = cashierOrder("1:96001:96001", """
        {"name":"现场样品","specification":"白色","cents":1234,"quantity":2,"customized":true}
        """);
    String created = mvc.perform(post(BASE).contentType("application/json").content(input))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    String repeated = mvc.perform(post(BASE).contentType("application/json").content(input))
        .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    assertEquals(created, repeated);
    assertEquals(1L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
    var order = jdbc.queryForMap("""
        SELECT store_id,tenant_id,customer_name,status,created_by_account_id,creator_name,owner_account_id,owner_name,
          created_at,updated_at,order_note,order_no,total_amount FROM store_sales_orders
        """);
    assertEquals(STORE, order.get("store_id"));
    assertEquals(1L, order.get("tenant_id"));
    assertEquals(ACTOR, order.get("created_by_account_id"));
    assertEquals(ACTOR, order.get("owner_account_id"));
    assertEquals("导购", order.get("creator_name"));
    assertEquals("导购", order.get("owner_name"));
    assertEquals(order.get("created_at"), order.get("updated_at"));
    assertEquals("王女士", order.get("customer_name"));
    assertEquals("待电话确认送货", order.get("order_note"));
    assertEquals("pending", order.get("status"));
    assertEquals("24.68", order.get("total_amount").toString());
    assertTrue(order.get("order_no").toString().matches("XS[0-9]{13}"));
    var line = jdbc.queryForMap("SELECT manual_entry,customized,quantity,reserved_quantity FROM store_sales_order_lines");
    assertEquals(true, line.get("manual_entry"));
    assertEquals(true, line.get("customized"));
    assertEquals(2, line.get("quantity"));
    assertEquals(0, line.get("reserved_quantity"));
    mvc.perform(get(BASE)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.items[0].creator").value("导购"))
        .andExpect(jsonPath("$.data.items[0].number").value(order.get("order_no")))
        .andExpect(jsonPath("$.data.items[0].lines[0].manualEntry").value(true))
        .andExpect(jsonPath("$.data.items[0].lines[0].customized").value(true))
        .andExpect(jsonPath("$.data.items[0].lines[0].name").value("现场样品"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void cashierUsesTheActiveStoreSkuPriceAndStockWithoutReservingStock(String type) throws Exception {
    long product = 960021, sku = 960022, category = 960023;
    jdbc.update("""
        INSERT INTO %s_products(id,name,total_stock,source_status,status)
        VALUES(?,'收银测试现货',3,'selling','selling')
        """.formatted(type), product);
    try {
      jdbc.update("""
          INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price,sku_order)
          VALUES(?,?,'现货规格',3,10,10)
          """.formatted(type, type), sku, product);
      jdbc.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(?,?,?,'收银测试分类')",
          category, STORE, type);
      jdbc.update("""
          INSERT INTO store_%s_products(edit_version,tenant_id,store_id,%s_product_id,status,selected_by_account_id,store_category_id)
          VALUES(UUID(),1,?,?,'selling',1,?)
          """.formatted(type, type), STORE, product, category);
      jdbc.update("""
          INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
          VALUES(?,?,?,100,'manual',1)
          """.formatted(type), STORE, product, sku);
      com.zdm.platform.inventory.SupplyCatalogFixture.ready(jdbc,type,STORE,product,960021L);
      jdbc.update("""
          INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code)
          VALUES(960024,UUID(),'cashier-spec','image','image/png','supply-chain')
          """);
      jdbc.update("""
          INSERT INTO media_references(media_id,business_domain,business_id,field_key,owner_client_code)
          VALUES(960024,?,?,?,'supply-chain')
          """, type.toUpperCase(java.util.Locale.ROOT) + "_PRODUCT", product, "specSku:" + sku);
      String picture = "/api/open/media/" + jdbc.queryForObject("SELECT public_id FROM media_assets WHERE id=960024", String.class);
      String context = "1:96001:96001";
      String key = type + ":" + product;
      mvc.perform(get(BASE + "/cashier/catalog").param("context", context).param("keyword", "收银测试现货"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.data.products[0].id").value(key))
          .andExpect(jsonPath("$.data.products[0].specs[0].specImageUrl").value(picture))
          .andExpect(jsonPath("$.data.products[0].specs[0].stock").value(3))
          .andExpect(jsonPath("$.data.products[0].specs[0].cents").value(10000));
      String line = """
          {"product":"%s","spec":"%s:%d","cents":10000,"quantity":2,
           "shown":{"name":"收银测试现货","specification":"现货规格","imageUrl":"old-main","specImageUrl":"%s"}}
          """.formatted(key, key, sku, picture);
      String path = BASE + "/cashier/check";
      String check = cashierOrder(context, line);
      String issue = "$.data['" + key + ":" + sku + "']";
      mvc.perform(post(path).contentType("application/json").content(check))
          .andExpect(status().isOk()).andExpect(jsonPath(issue).doesNotExist());
      mvc.perform(post(path).contentType("application/json").content(check.replace(picture, "old-spec").replace("现货规格", "旧规格")))
          .andExpect(jsonPath(issue + ".reason").value("规格信息、规格图片有更新"));
      for (String changed : List.of(check.replace(picture, "old-spec"), check.replace("现货规格", "旧规格"),
          check.replace("收银测试现货", "旧名称"))) {
        mvc.perform(post(BASE).contentType("application/json").content(changed)).andExpect(status().isBadRequest())
            .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
                .string("X-Zdm-Operation-Blocked", "true"));
      }
      assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Integer.class));
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line)))
          .andExpect(status().isOk());
      assertEquals(3, jdbc.queryForObject("SELECT stock FROM " + type + "_product_variants WHERE id=?", Integer.class, sku));
      assertEquals(0, jdbc.queryForObject("SELECT reserved_quantity FROM store_sales_order_lines", Integer.class));
      assertEquals(sku, jdbc.queryForObject("SELECT source_sku_id FROM store_sales_order_lines", Long.class));
      String ref = key + ":" + sku;
      String body = """
          {"context":"%s","lines":[{"product":"%s","spec":"%s","cents":10000,"quantity":5},
            {"product":"service:999999","spec":"service:999999","cents":1,"quantity":1}]}
          """.formatted(context, key, ref);
      mvc.perform(post(path).contentType("application/json").content(body)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data['" + ref + "'].available").value(3))
          .andExpect(jsonPath("$.data['service:999999'].reason").value("服务已删除"));
      mvc.perform(post(path).contentType("application/json").content(body.replace(context, "1:96002:96001")))
          .andExpect(status().isForbidden());
      jdbc.update("UPDATE store_" + type + "_sale_prices SET sale_price=123 WHERE sku_id=?", sku);
      jdbc.update("UPDATE " + type + "_products SET name='修改后商品' WHERE id=?", product);
      long order = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
      var copied = copyDraft(order).path("lines").get(0);
      assertEquals("修改后商品", copied.path("name").asText());
      assertEquals(12300, copied.path("cents").asInt());
      assertEquals(2, copied.path("quantity").asInt());
      assertEquals(100, jdbc.queryForObject("SELECT unit_price FROM store_sales_order_lines", Integer.class));
      mvc.perform(post(path).contentType("application/json").content(body))
          .andExpect(jsonPath(issue + ".available").value(3))
          .andExpect(jsonPath(issue + ".update.reason").value("价格有更新"));
      assertEquals(picture, copied.path("specImageUrl").asText());
      mvc.perform(post(path).contentType("application/json").content(check))
          .andExpect(jsonPath(issue + ".reason").value("商品名称、价格有更新"))
          .andExpect(jsonPath(issue + ".update.cents").value(12300))
          .andExpect(jsonPath(issue + ".available").doesNotExist());
      jdbc.update("DELETE FROM media_references WHERE media_id=960024");
      mvc.perform(post(path).contentType("application/json").content(check))
          .andExpect(jsonPath(issue + ".reason").value("商品名称、规格图片、价格有更新"));
      mvc.perform(post(path).contentType("application/json").content(check.replace(picture, "").replace("\"specImageUrl\":\"\"", "\"specImageUrl\":null")))
          .andExpect(jsonPath(issue + ".reason").value("商品名称、商品图片、价格有更新"));
      jdbc.update("UPDATE store_" + type + "_products SET status='warehouse' WHERE " + type + "_product_id=?", product);
      mvc.perform(post(path).contentType("application/json").content(body))
          .andExpect(jsonPath("$.data['" + ref + "'].reason").value("该商品已放入仓库"));
      jdbc.update("UPDATE store_" + type + "_products SET status='recycle' WHERE " + type + "_product_id=?", product);
      assertEquals("收银测试现货", copyDraft(order).path("lines").get(0).path("name").asText());
      mvc.perform(post(path).contentType("application/json").content(body))
          .andExpect(jsonPath("$.data['" + ref + "'].reason").value("该商品已放入回收站"))
          .andExpect(jsonPath(issue + ".deleted").value(true));
      identity(STORE, "admin", "all", PENDING);
      mvc.perform(post(path).contentType("application/json").content(body)).andExpect(status().isForbidden());
    } finally {
      jdbc.update("DELETE FROM media_references WHERE media_id=960024");
      jdbc.update("DELETE FROM media_assets WHERE id=960024");
      jdbc.update("DELETE FROM store_" + type + "_sale_prices WHERE sku_id=?", sku);
      jdbc.update("DELETE FROM store_" + type + "_products WHERE " + type + "_product_id=?", product);
      jdbc.update("DELETE FROM " + type + "_product_prices WHERE sku_id=?",sku);
      jdbc.update("DELETE FROM " + type + "_product_guide_prices WHERE sku_id=?",sku);
      jdbc.update("UPDATE stores SET store_level_id=NULL WHERE store_level_id=960021 AND id=?",STORE);
      jdbc.update("DELETE FROM store_levels WHERE id=960021");
      jdbc.update("DELETE FROM " + type + "_product_variants WHERE id=?", sku);
      jdbc.update("DELETE FROM " + type + "_products WHERE id=?", product);
      jdbc.update("DELETE FROM store_categories WHERE id=?", category);
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  @org.springframework.transaction.annotation.Transactional
  void cashierAndStoreDetailResolveTheSameLayeredPhotos(String type) throws Exception {
    long product = 960050;
    String domain = type.toUpperCase(java.util.Locale.ROOT) + "_PRODUCT";
    jdbc.update("""
        INSERT INTO %s_products(id,name,total_stock,source_status,status)
        VALUES(?,'分层规格取图测试',8,'selling','selling')
        """.formatted(type), product);
    jdbc.update("""
        INSERT INTO store_%s_products(edit_version,tenant_id,store_id,%s_product_id,status,selected_by_account_id)
        VALUES(UUID(),1,?,?,'selling',1)
        """.formatted(type, type), STORE, product);
    var urls = new String[8];
    for (int i = 0; i < 8; i++) {
      long sku = 960051 + i;
      long media = 960061 + i;
      String first = "选项" + (1 + i / 4), second = "尺寸" + (1 + i / 2 % 2), third = "属性" + (1 + i % 2);
      jdbc.update("""
          INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price,sku_order,
            display_mode,sales_attributes,spec_group_ids)
          VALUES(?,?,?,1,10,?,'layered',JSON_OBJECT('attribute_57',?,'attribute_58',?,'attribute_59',?),
            JSON_OBJECT('attribute_57',?,'attribute_58',?,'attribute_59',?))
          """.formatted(type, type), sku, product, String.join(" / ", first, second, third), i,
          first, second, third, "first-" + i / 4, "second-" + i / 2 % 2, "third-" + i % 2);
      jdbc.update("""
          INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
          VALUES(?,?,?,100,'manual',1)
          """.formatted(type), STORE, product, sku);
      String publicId = java.util.UUID.randomUUID().toString();
      jdbc.update("""
          INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code)
          VALUES(?,?,?,'image','image/png','supply-chain')
          """, media, publicId, "layered-" + sku);
      urls[i] = "/api/open/media/" + publicId;
      addSpecPhoto(domain, product, media, "specSku:" + sku + ":attribute_59");
    }
    com.zdm.platform.inventory.SupplyCatalogFixture.ready(jdbc,type,STORE,product,960021L);
    assertStoreAndCashierPhotos(type, product, urls);

    // The same second-layer value can have a photo under one parent and no photo under another.
    jdbc.update("DELETE FROM media_references WHERE business_domain=? AND business_id=?", domain, product);
    addSpecPhoto(domain, product, 960061, "specSku:960051:attribute_58");
    addSpecPhoto(domain, product, 960061, "specSku:960052:attribute_58");
    addSpecPhoto(domain, product, 960063, "specGroup:second-1");
    assertStoreAndCashierPhotos(type, product, urls[0], urls[0], urls[2], urls[2], null, null, urls[2], urls[2]);

    jdbc.update("DELETE FROM media_references WHERE business_domain=? AND business_id=?", domain, product);
    addSpecPhoto(domain, product, 960061, "specGroup:first-0");
    assertStoreAndCashierPhotos(type, product, urls[0], urls[0], urls[0], urls[0], null, null, null, null);

    // A direct product ID bypasses keyword matching, but still requires this store's listing.
    identity(OTHER_STORE, "admin", "all", "all");
    mvc.perform(get(BASE + "/cashier/catalog")
            .param("context", "1:96002:96001").param("product", type + ":" + product))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products").isEmpty())
        .andExpect(jsonPath("$.data.pairings").isEmpty());
  }

  private void addSpecPhoto(String domain, long product, long media, String key) {
    jdbc.update("""
        INSERT INTO media_references(media_id,business_domain,business_id,field_key,owner_client_code)
        VALUES(?,?,?,?,'supply-chain')
        """, media, domain, product, key);
  }

  private void assertStoreAndCashierPhotos(String type, long product, String... urls) throws Exception {
    var detail = mvc.perform(get("/api/admin/store-" + type + "-products/" + product))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.skus.length()").value(urls.length));
    var cashier = mvc.perform(get(BASE + "/cashier/catalog")
            .param("context", "1:96001:96001").param("keyword", "分层规格取图测试"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products[0].specs.length()").value(urls.length));
    for (int i = 0; i < urls.length; i++) {
      String row = "$.data.skus[" + i + "]";
      String spec = "$.data.products[0].specs[" + i + "]";
      detail.andExpect(jsonPath(row + ".skuId").value(960051 + i));
      cashier.andExpect(jsonPath(spec + ".id").value(type + ":" + product + ":" + (960051 + i)));
      if (urls[i] == null) {
        detail.andExpect(jsonPath(row + ".specImage").doesNotExist());
        cashier.andExpect(jsonPath(spec + ".specImageUrl").doesNotExist());
      } else {
        detail.andExpect(jsonPath(row + ".specImage.url").value(urls[i]));
        cashier.andExpect(jsonPath(spec + ".specImageUrl").value(urls[i]));
      }
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  @org.springframework.transaction.annotation.Transactional
  void cashierSeparatesVisibleAndOrderableSpecifications(String type) throws Exception {
    String key = type + ":960071";
    jdbc.update("""
        INSERT INTO %s_products(id,name,total_stock,source_status,status)
        VALUES(960071,'库存边界测试',2,'selling','selling')
        """.formatted(type));
    jdbc.update("""
        INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price,sku_order,allow_oversell,spec_deleted)
        VALUES(960072,960071,'无货',0,10,1,FALSE,FALSE),(960073,960071,'缺货',0,10,2,TRUE,FALSE),
              (960074,960071,'现货',2,10,3,TRUE,FALSE),(960075,960071,'已删',0,10,4,TRUE,TRUE)
        """.formatted(type,type));
    jdbc.update("""
        INSERT INTO store_%s_products(edit_version,tenant_id,store_id,%s_product_id,status,selected_by_account_id)
        VALUES(UUID(),1,96001,960071,'selling',1)
        """.formatted(type,type));
    jdbc.update("""
        INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
        VALUES(96001,960071,960072,100,'manual',1),(96001,960071,960073,100,'manual',1),
              (96001,960071,960074,100,'manual',1)
        """.formatted(type));
    com.zdm.platform.inventory.SupplyCatalogFixture.ready(jdbc,type,STORE,960071,960021L);
    String catalog = BASE + "/cashier/catalog";
    String specs = "$.data.products[0].specs";
    mvc.perform(get(catalog).param("context", CONTEXT).param("keyword", "库存边界测试"))
        .andExpect(status().isOk()).andExpect(jsonPath(specs + ".length()").value(3))
        .andExpect(jsonPath(specs + "[0].id").value(key + ":960072"))
        .andExpect(jsonPath(specs + "[0].stock").value(0))
        .andExpect(jsonPath(specs + "[0].allowOversell").value(false))
        .andExpect(jsonPath(specs + "[0].cents").value(10000))
        .andExpect(jsonPath(specs + "[1].stock").value(0))
        .andExpect(jsonPath(specs + "[1].allowOversell").value(true))
        .andExpect(jsonPath(specs + "[2].stock").value(2));
    String line = """
        {"product":"%s","spec":"%s:960072","quantity":1,"cents":10000}
        """.formatted(key, key);
    String blocked = cashierOrder(CONTEXT, line);
    String check = BASE + "/cashier/check";
    mvc.perform(post(check).contentType("application/json").content(blocked))
        .andExpect(jsonPath("$.data['" + key + ":960072'].reason").value("暂无库存"));
    mvc.perform(post(BASE).contentType("application/json").content(blocked)).andExpect(status().isBadRequest());
    String allowed = cashierOrder(CONTEXT, line.replace("960072","960073") + "," +
        line.replace("960072","960074").replace("quantity\":1","quantity\":3"));
    mvc.perform(post(check).contentType("application/json").content(allowed))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data").isEmpty());
    mvc.perform(post(BASE).contentType("application/json").content(allowed)).andExpect(status().isOk());
    long order = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    for (var draft : List.of(editDraft(order), copyDraft(order))) {
      var lines = draft.path("lines");
      assertEquals(0, lines.get(0).get("stock").asInt());
      assertEquals(true, lines.get(0).get("allowOversell").asBoolean());
      assertEquals(2, lines.get(1).get("stock").asInt());
      assertEquals(3, lines.get(1).get("quantity").asInt());
    }
    jdbc.update("UPDATE " + type + "_product_variants SET stock=0,allow_oversell=FALSE WHERE " + type + "_product_id=960071");
    jdbc.update("UPDATE " + type + "_products SET total_stock=0 WHERE id=960071");
    sqlSession.clearCache();
    mvc.perform(get(catalog).param("context", CONTEXT).param("product", key))
        .andExpect(status().isOk()).andExpect(jsonPath(specs + ".length()").value(3))
        .andExpect(jsonPath(specs + "[1].allowOversell").value(false));
    mvc.perform(post(check).contentType("application/json").content(allowed))
        .andExpect(jsonPath("$.data['" + key + ":960073'].available").value(0));
    jdbc.update("UPDATE " + type + "_products SET supply_sold_out=TRUE WHERE id=960071");
    sqlSession.clearCache();
    mvc.perform(get(catalog).param("context", CONTEXT).param("product", key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products").isEmpty());
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  @org.springframework.transaction.annotation.Transactional
  void cashierKeepsRemovedSpecsOnlyInHistoryAndSellsTheRemainingPricedSpec(String type) throws Exception {
    String context = "1:96001:96001";
    String key = type + ":960031";
    String path = BASE + "/cashier/catalog";
    jdbc.update("""
        INSERT INTO %s_products(id,name,total_stock,source_status,status)
        VALUES(960031,'门店保留商品',0,'recycle','recycle')
        """.formatted(type));
    jdbc.update("""
        INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price,spec_deleted)
        VALUES(960032,960031,'上游已删',0,10,TRUE)
        """.formatted(type, type));
    jdbc.update("""
        INSERT INTO store_%s_products(edit_version,tenant_id,store_id,%s_product_id,status,selected_by_account_id)
        VALUES(UUID(),1,96001,960031,'selling',1),(UUID(),1,96002,960031,'selling',1)
        """.formatted(type, type));
    jdbc.update("""
        INSERT INTO catalog_spec_tasks(product_kind,product_id,tenant_id,store_id,sku_id,task_state,snapshot,handled)
        VALUES(?,960031,1,96001,960032,'removed',
          JSON_OBJECT('variant',JSON_OBJECT('skuId',960032,'variantLabel','本店双盆','salePrice',130,'stock',4)),FALSE),
          (?,960031,1,96002,960032,'removed',
          JSON_OBJECT('variant',JSON_OBJECT('skuId',960032,'variantLabel','另一门店','salePrice',230)),TRUE),
          (?,960031,NULL,0,960032,'removed',JSON_OBJECT('variant',JSON_OBJECT('skuId',960032)),TRUE)
        """, type, type, type);
    jdbc.update("""
        INSERT INTO store_services(id,tenant_id,store_id,name,price,enabled,created_by_account_id,creator_name)
        VALUES(960033,1,96001,'安装',80,TRUE,1,'导购')
        """);
    jdbc.update("INSERT INTO store_bundles(id,tenant_id,store_id,shelf,member_signature) VALUES(960034,1,96001,'selling',SHA2('040',256))");
    jdbc.update("""
        INSERT INTO store_bundle_members(bundle_id,member_type,product_id,product_name,quantity,position_index)
        VALUES(960034,'service',960033,'安装',1,0),(960034,?,960031,'门店保留商品',1,1)
        """, type);
    mvc.perform(get(path).param("context", context).param("keyword", "门店保留商品"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products").isEmpty());
    mvc.perform(get(path).param("context", context).param("product", "service:960033"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.pairings").isEmpty());
    String line = """
        {"product":"%s","spec":"%s:960032","cents":13000,"quantity":4}
        """.formatted(key, key);
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line.replace("13000", "12999"))))
        .andExpect(status().isBadRequest());
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line.replace("quantity\":4", "quantity\":5"))))
        .andExpect(status().isBadRequest());
    String setStock = """
        UPDATE catalog_spec_tasks SET snapshot=JSON_SET(snapshot,'$.variant.stock',?)
        WHERE product_kind=? AND product_id=960031 AND store_id=96001 AND sku_id=960032
        """;
    jdbc.update(setStock, 0, type);
    mvc.perform(get(path).param("context", context).param("product", key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products").isEmpty());
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line)))
        .andExpect(status().isBadRequest());
    jdbc.update(setStock, 4, type);
    jdbc.update("UPDATE " + type + "_products SET total_stock=4,source_status='selling' WHERE id=960031");
    jdbc.update("""
        INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price)
        VALUES(960035,960031,'黑色',4,10)
        """.formatted(type,type));
    jdbc.update("""
        INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
        VALUES(96001,960031,960035,130,'manual',1),(96002,960031,960035,230,'manual',1)
        """.formatted(type));
    com.zdm.platform.inventory.SupplyCatalogFixture.ready(jdbc,type,STORE,960031,960021L);
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) VALUES(960022,'新增加盟店',2)");
    jdbc.update("UPDATE stores SET store_level_id=960022 WHERE id=?",OTHER_STORE);
    sqlSession.clearCache();
    identity(OTHER_STORE, "admin", "all", "all");
    mvc.perform(get(path).param("context", "1:96002:96001").param("product", key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products").isEmpty());
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder("1:96002:96001", line)))
        .andExpect(status().isBadRequest());
    com.zdm.platform.inventory.SupplyCatalogFixture.ready(jdbc,type,OTHER_STORE,960031,960022L);
    sqlSession.clearCache();
    mvc.perform(get(path).param("context", "1:96002:96001").param("product", key))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products[0].specs.length()").value(1))
        .andExpect(jsonPath("$.data.products[0].specs[0].cents").value(23000));
    identity(STORE, "admin", "all", "all");
    mvc.perform(get(path).param("context", context).param("keyword", "门店保留商品"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products[0].id").value(key))
        .andExpect(jsonPath("$.data.products[0].specs.length()").value(1))
        .andExpect(jsonPath("$.data.products[0].specs[0].id").value(key + ":960035"))
        .andExpect(jsonPath("$.data.products[0].specs[0].stock").value(4))
        .andExpect(jsonPath("$.data.products[0].specs[0].cents").value(13000));
    mvc.perform(get(path).param("context", context).param("product", "service:960033"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.pairings[0].specs[0].id").value(key + ":960035"))
        .andExpect(jsonPath("$.data.pairings[0].specs[0].stock").value(4))
        .andExpect(jsonPath("$.data.pairings[0].specs[0].cents").value(13000));
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line)))
        .andExpect(status().isBadRequest());
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line.replace(":960032",":960035"))))
        .andExpect(status().isOk());
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_order_lines
        WHERE source_type=? AND source_product_id=960031 AND source_sku_id=960035
          AND unit_price=130 AND quantity=4 AND line_amount=520
        """, Integer.class, type));
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM catalog_spec_tasks WHERE product_kind=? AND product_id=960031 AND store_id=96001
          AND sku_id=960032 AND handled=FALSE AND JSON_EXTRACT(snapshot,'$.variant.stock')=4
        """,Integer.class,type));
    jdbc.update("UPDATE catalog_spec_tasks SET handled=TRUE WHERE product_kind=? AND product_id=960031 AND store_id=96001", type);
    String nextRequest = cashierOrder(context, line).replace("0bea3683", "0bea3684");
    mvc.perform(post(BASE).contentType("application/json").content(nextRequest))
        .andExpect(status().isBadRequest());
  }

  @Test void cashierDraftImageBecomesAnOrderReferenceAndRequiresOrderReadPermissions() throws Exception {
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(new BufferedImage(1, 1, BufferedImage.TYPE_INT_RGB), "png", bytes);
    var photo = new MockMultipartFile("file", "sales-cashier.png", "image/png", bytes.toByteArray());
    String context = "1:96001:96001";
    mvc.perform(multipart(BASE + "/cashier/images").file(photo).param("context", context))
        .andExpect(status().isOk());
    long image = jdbc.queryForObject("""
        SELECT id FROM media_assets WHERE original_name='sales-cashier.png' AND store_id=96001
        """, Long.class);
    try {
      String line = """
          {"name":"收银测试图片","specification":"样品","cents":100,"quantity":1,"imageId":%d}
          """.formatted(image);
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, line)))
          .andExpect(status().isOk());
      long order = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
      assertEquals(image, jdbc.queryForObject("""
          SELECT media_id FROM media_references WHERE business_domain='STORE_SALES_ORDER_IMAGE' AND business_id=?
          """, Long.class, order));
      String imagePath = BASE + "/" + order + "/images/" + image;
      var copy = copyDraft(order);
      mvc.perform(post(BASE).contentType("application/json").content(copy.toString())).andExpect(status().isOk());
      long second = jdbc.queryForObject("SELECT id FROM store_sales_orders WHERE id<>?", Long.class, order);
      assertEquals(2, jdbc.queryForObject("""
          SELECT COUNT(*) FROM media_references WHERE business_domain='STORE_SALES_ORDER_IMAGE' AND media_id=?
          """, Integer.class, image));
      mvc.perform(get(BASE + "/" + second + "/images/" + image)).andExpect(status().isOk());
      identity(STORE, "admin", "self", PENDING);
      mvc.perform(get(imagePath)).andExpect(status().isOk());
      identity(STORE, "admin", "self", CREATE);
      mvc.perform(get(imagePath)).andExpect(status().isForbidden());
    } finally {
      jdbc.update("DELETE FROM media_references WHERE media_id=?", image);
      jdbc.update("DELETE FROM media_assets WHERE id=?", image);
    }
  }

  @Test void cashierFiltersStoreServicesAndRevalidatesQuantityPriceAndNamesAtSave() throws Exception {
    jdbc.update("""
        INSERT INTO store_services (id,tenant_id,store_id,name,price,enabled,created_by_account_id,creator_name)
        VALUES (960011,1,96001,'收银测试配送',80,TRUE,1,'导购'),
               (960012,1,96001,'收银测试停用',80,FALSE,1,'导购'),
               (960013,1,96002,'收银测试跨店',80,TRUE,1,'导购')
        """);
    String context = "1:96001:96001";
    String path = BASE + "/cashier/catalog";
    try {
      String delivery = """
          {"product":"service:960011","spec":"service:960011","cents":8000,"quantity":1}
          """;
      identity(STORE, "admin", "self", PENDING);
      mvc.perform(get(path).param("context", context).param("keyword", "收银测试")).andExpect(status().isForbidden());
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, delivery)))
          .andExpect(status().isForbidden());
      identity(STORE, "admin", "self", CREATE);
      mvc.perform(get(path).param("context", context).param("keyword", "收银测试"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.data.products.length()").value(1))
          .andExpect(jsonPath("$.data.products[0].specs[0].cents").value(8000));
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder("1:96002:96001", delivery)))
          .andExpect(status().isForbidden());
      for (String invalid : List.of(delivery.replace("960011", "960012"), delivery.replace("960011", "960013"),
          delivery.replace("8000", "8100"), delivery.replace("\"quantity\":1", "\"quantity\":2"),
          delivery + "," + delivery, delivery + """
          ,{"name":" 收银测试配送 ","specification":"现场补录","cents":8000,"quantity":1}
          """)) {
        mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, invalid)))
            .andExpect(status().isBadRequest());
      }
      assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(context, delivery)))
          .andExpect(status().isOk());
      assertEquals("service", jdbc.queryForObject("SELECT source_type FROM store_sales_order_lines", String.class));
      identity(STORE, "admin", "self", PENDING);
      mvc.perform(get(BASE)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.items[0].shipped").value(0))
          .andExpect(jsonPath("$.data.items[0].pending").value(1))
          .andExpect(jsonPath("$.data.items[0].lines[0].sourceType").value("service"))
          .andExpect(jsonPath("$.data.items[0].lines[0].serviceStatus").value("not_started"));
      assertEquals(960011L, jdbc.queryForObject("SELECT source_product_id FROM store_sales_order_lines", Long.class));
    } finally {
      jdbc.update("DELETE FROM store_services WHERE id BETWEEN 960011 AND 960013");
    }
  }

  private static final String CHECK = """
      {"context":"1:96001:96001","ownerAccountId":96001,"phone":"13800008888"}
      """;
  private static final String SAMPLE = """
      {"name":"样品","specification":"白色","cents":500,"quantity":1}
      """;

  private static final String EDIT = "store.order-management.sales.pending.edit";
  private static final String CONTEXT = "1:96001:96001";

  private com.fasterxml.jackson.databind.node.ObjectNode editDraft(long id) throws Exception {
    byte[] response = mvc.perform(get(BASE + "/" + id + "/edit").param("context", CONTEXT))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.contact.phone").isNotEmpty())
        .andReturn().getResponse().getContentAsByteArray();
    var data = new com.fasterxml.jackson.databind.ObjectMapper().readTree(response).get("data");
    return ((com.fasterxml.jackson.databind.node.ObjectNode) data).put("context", CONTEXT);
  }

  private com.fasterxml.jackson.databind.node.ObjectNode copyDraft(long id) throws Exception {
    byte[] response = mvc.perform(get(BASE + "/" + id + "/copy").param("context", CONTEXT))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.note").value(""))
        .andExpect(jsonPath("$.data.contact.phone").value("13800008888"))
        .andReturn().getResponse().getContentAsByteArray();
    var data = (com.fasterxml.jackson.databind.node.ObjectNode)
        new com.fasterxml.jackson.databind.ObjectMapper().readTree(response).get("data");
    data.remove(List.of("id", "number", "version", "ownerName"));
    for (var item : data.get("lines")) {
      var line = (com.fasterxml.jackson.databind.node.ObjectNode) item;
      var lineId = line.remove("lineId");
      if (line.path("manualEntry").asBoolean()) line.set("copiedLineId", lineId);
      line.remove(List.of("imageUrl", "manualEntry"));
    }
    return data.put("context", CONTEXT).put("copyFrom", id).put("requestId", java.util.UUID.randomUUID().toString());
  }

  @Test void copyUsesSourceStatusPermissionsAndCreatesOneIndependentUnpaidOrder() throws Exception {
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, SAMPLE)))
        .andExpect(status().isOk());
    long id = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    String path = BASE + "/" + id + "/copy";
    for (String state : List.of("pending", "confirmed", "shipped", "completed", "cancelled")) {
      jdbc.update("UPDATE store_sales_orders SET status=?,net_received_amount=2", state);
      String prefix = "store.order-management.sales." + state;
      identity(STORE, "admin", "self", CREATE, prefix + ".view", prefix + ".copy");
      copyDraft(id);
    }
    var source = jdbc.queryForMap("SELECT * FROM store_sales_orders WHERE id=?", id);
    var draft = copyDraft(id);
    String view = "store.order-management.sales.cancelled.view";
    String copy = "store.order-management.sales.cancelled.copy";
    for (String[] rights : List.of(new String[]{CREATE, view}, new String[]{CREATE, copy}, new String[]{view, copy})) {
      identity(STORE, "admin", "self", rights);
      mvc.perform(get(path).param("context", CONTEXT)).andExpect(status().isForbidden());
      mvc.perform(post(BASE).contentType("application/json").content(draft.toString())).andExpect(status().isForbidden());
    }
    identity(OTHER_STORE, "admin", "all", "all");
    mvc.perform(get(path).param("context", "1:96002:96001")).andExpect(status().isBadRequest());
    identity(STORE, "admin", "self", CREATE, view, copy);
    var item = (com.fasterxml.jackson.databind.node.ObjectNode) draft.at("/lines/0");
    long line = item.get("copiedLineId").asLong();
    item.put("copiedLineId", line + 1);
    mvc.perform(post(BASE).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
    item.put("copiedLineId", line).put("quantity", 3).put("customized", true);
    for (int i = 0; i < 2; i++) {
      mvc.perform(post(BASE).contentType("application/json").content(draft.toString())).andExpect(status().isOk());
    }
    assertEquals(source, jdbc.queryForMap("SELECT * FROM store_sales_orders WHERE id=?", id));
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(DISTINCT order_no) FROM store_sales_orders", Integer.class));
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders o JOIN store_sales_order_lines l ON l.order_id=o.id
        WHERE o.id<>? AND o.status='pending' AND o.order_note='' AND o.net_received_amount=0
          AND o.total_amount=15 AND l.quantity=3 AND l.customized AND l.shipped_quantity=0 AND l.cancelled_quantity=0
        """, Integer.class, id));
  }

  @Test void copyCannotReuseCatalogPriceOrDisabledService() throws Exception {
    jdbc.update("""
        INSERT INTO store_services(id,tenant_id,store_id,name,price,enabled,created_by_account_id,creator_name)
        VALUES (960017,1,96001,'复制配送',80,TRUE,1,'导购')
        """);
    try {
      mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, """
          {"product":"service:960017","spec":"service:960017","cents":8000,"quantity":1}
          """))).andExpect(status().isOk());
      var draft = copyDraft(jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class));
      jdbc.update("UPDATE store_services SET price=81 WHERE id=960017");
      long order = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
      assertEquals(8100, copyDraft(order).path("lines").get(0).path("cents").asInt());
      mvc.perform(post(BASE).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest())
          .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header()
              .string("X-Zdm-Operation-Blocked", "true"));
      jdbc.update("UPDATE store_services SET price=80,enabled=FALSE WHERE id=960017");
      String body = """
          {"context":"1:96001:96001","lines":[{"product":"service:960017","spec":"service:960017","cents":8000,"quantity":1}]}
          """;
      mvc.perform(post(BASE + "/cashier/check").contentType("application/json").content(body))
          .andExpect(jsonPath("$.data['service:960017'].reason").value("服务已停用"));
      jdbc.update("UPDATE store_sales_orders SET owner_account_id=96002 WHERE id=?", order);
      assertEquals("", copyDraft(order).path("ownerAccountId").asText());
      mvc.perform(post(BASE).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
      assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Integer.class));
    } finally {
      jdbc.update("DELETE FROM store_services WHERE id=960017");
    }
  }

  @Test void updateKeepsOriginalOrderAndLinksNewOrExistingCustomersWithoutChangingProfiles() throws Exception {
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, SAMPLE)))
        .andExpect(status().isOk());
    jdbc.update("UPDATE store_sales_orders SET net_received_amount=2");
    String protectedFields = "SELECT id,order_no,owner_account_id,creator_name,created_at,net_received_amount,status FROM store_sales_orders";
    var original = jdbc.queryForMap(protectedFields);
    long id = ((Number) original.get("id")).longValue();
    long buyer = jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class);
    long lineId = jdbc.queryForObject("SELECT id FROM store_sales_order_lines", Long.class);
    identity(STORE, "admin", "self", PENDING, EDIT);
    var draft = editDraft(id);
    assertEquals("13800008888", draft.at("/contact/phone").asText());
    assertEquals("北滘镇8号", draft.at("/contact/detail").asText());
    assertEquals("待电话确认送货", draft.get("note").asText());
    var line = (com.fasterxml.jackson.databind.node.ObjectNode) draft.at("/lines/0");
    assertEquals(lineId, line.path("lineId").asLong());
    line.put("quantity", 3).put("customized", true);
    var buyerInput = (com.fasterxml.jackson.databind.node.ObjectNode) draft.get("contact");
    buyerInput.put("name","新姓名").put("phone","13900002222");
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(draft.toString()))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.number").value(original.get("order_no")));
    long linked = jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class);
    assertTrue(linked != buyer);
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_customers WHERE id=? AND store_id=96001 AND owner_account_id=96001
          AND name='新姓名' AND phone='13900002222'
        """, Integer.class, linked));
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_customers WHERE id=? AND name='王女士' AND phone='13800008888'
        """, Integer.class, buyer));
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_order_lines WHERE id=? AND quantity=3 AND customized AND line_amount=15",Integer.class,lineId));
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE total_amount=15 AND recipient_name='李先生'",Integer.class));
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(draft.toString()))
        .andExpect(status().isBadRequest());
    var rename = editDraft(id);
    ((com.fasterxml.jackson.databind.node.ObjectNode) rename.get("contact")).put("name","更名");
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(rename.toString())).andExpect(status().isOk());
    assertEquals(linked, jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class));
    assertEquals("更名", jdbc.queryForObject("SELECT customer_name FROM store_sales_orders", String.class));
    assertEquals("新姓名", jdbc.queryForObject("SELECT name FROM store_customers WHERE id=?", String.class, linked));
    jdbc.update("""
        INSERT INTO store_customers(tenant_id,store_id,owner_account_id,name,phone,remark,requirement,status)
        VALUES(1,96001,96001,'已有客户','13900003333','保留备注','','archived')
        """);
    var transfer = editDraft(id);
    ((com.fasterxml.jackson.databind.node.ObjectNode) transfer.get("contact")).put("phone","13900003333").put("name","下单快照");
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(transfer.toString())).andExpect(status().isOk());
    assertEquals(original, jdbc.queryForMap(protectedFields));
    assertEquals(3, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    assertEquals("王女士", jdbc.queryForObject("SELECT name FROM store_customers WHERE id=?", String.class, buyer));
    assertEquals("新姓名", jdbc.queryForObject("SELECT name FROM store_customers WHERE id=?", String.class, linked));
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders o JOIN store_customers c ON c.id=o.customer_id
        WHERE c.name='已有客户' AND c.status='archived' AND c.remark='保留备注' AND o.customer_name='下单快照'
        """,Integer.class));
  }

  @Test void editingOneOrderPreservesTheSharedCustomerAndOtherOrdersAfterProfileCorrection() throws Exception {
    String input = cashierOrder(CONTEXT, SAMPLE);
    mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
    long id = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    long buyer = jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class);
    mvc.perform(post(BASE).contentType("application/json").content(input.replace("0bea3683", "0bea3684")))
        .andExpect(status().isOk());
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE customer_id=?", Integer.class, buyer));
    String otherOrder = "SELECT * FROM store_sales_orders WHERE id<>?";
    var other = jdbc.queryForMap(otherOrder, id);
    // A separate customer-management edit makes the order phone differ from the live customer phone.
    jdbc.update("UPDATE store_customers SET name='客户档案',phone='13900007777',remark='保留备注' WHERE id=?", buyer);
    String profile = "SELECT * FROM store_customers WHERE id=?";
    var corrected = jdbc.queryForMap(profile, buyer);
    identity(STORE, "admin", "self", PENDING, EDIT);
    var shipping = editDraft(id);
    ((com.fasterxml.jackson.databind.node.ObjectNode) shipping.get("contact")).put("recipientPhone", "13900009999");
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(shipping.toString())).andExpect(status().isOk());
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders WHERE id=? AND customer_id=? AND customer_phone='13800008888'
          AND customer_name='王女士' AND recipient_phone='13900009999'
        """, Integer.class, id, buyer));
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    assertEquals(corrected, jdbc.queryForMap(profile, buyer));

    var changePhone = editDraft(id);
    ((com.fasterxml.jackson.databind.node.ObjectNode) changePhone.get("contact")).put("phone", "13900009999");
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(changePhone.toString())).andExpect(status().isOk());
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders o JOIN store_customers c ON c.id=o.customer_id
        WHERE o.id=? AND c.id<>? AND c.phone='13900009999' AND o.customer_phone=c.phone AND c.name='王女士'
        """, Integer.class, id, buyer));
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    assertEquals(corrected, jdbc.queryForMap(profile, buyer));
    assertEquals(other, jdbc.queryForMap(otherOrder, id));
  }

  @Test void legacyOrderLinksOrCreatesOnlyWithinTheSelectedOwnersCustomers() throws Exception {
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, SAMPLE))).andExpect(status().isOk());
    long id = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    long original = jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class);
    jdbc.update("UPDATE store_sales_orders SET customer_id=NULL");
    jdbc.update("UPDATE store_customers SET name='客户档案',status='archived' WHERE id=?", original);
    identity(STORE, "admin", "self", PENDING, EDIT);
    mvc.perform(put(BASE+"/"+id).contentType("application/json").content(editDraft(id).toString()))
        .andExpect(status().isOk());
    assertEquals(original, jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class));
    assertEquals("客户档案", jdbc.queryForObject("SELECT name FROM store_customers WHERE id=?", String.class, original));

    jdbc.update("UPDATE store_sales_orders SET customer_id=NULL");
    jdbc.update("INSERT INTO accounts(id,phone,display_name,status) VALUES (96002,'13996000002','同事','enabled')");
    try {
      jdbc.update("UPDATE store_customers SET owner_account_id=96002 WHERE id=?", original);
      var draft = editDraft(id);
      mvc.perform(put(BASE+"/"+id).contentType("application/json").content(draft.toString())).andExpect(status().isOk());
      mvc.perform(put(BASE+"/"+id).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
      assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
      assertEquals(1, jdbc.queryForObject("""
          SELECT COUNT(*) FROM store_sales_orders o JOIN store_customers c ON o.customer_id=c.id
          WHERE o.id=? AND c.owner_account_id=96001 AND c.phone='13800008888' AND c.name='王女士' AND c.id<>?
          """, Integer.class, id, original));
    } finally {
      jdbc.update("DELETE FROM store_customers WHERE store_id=96001 AND owner_account_id=96002");
      jdbc.update("DELETE FROM accounts WHERE id=96002");
    }
  }

  @Test void changingOwnerKeepsTheSourceCustomerAndLinksOrCreatesInDestination() throws Exception {
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, SAMPLE))).andExpect(status().isOk());
    long id = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    long source = jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class);
    String path = BASE + "/" + id;
    String terms = "store.order-management.sales.pending.terms";
    jdbc.update("INSERT INTO accounts(id,phone,display_name,status) VALUES (96002,'13996000002','小李','enabled')");
    try {
      jdbc.update("""
          INSERT INTO employees(id,account_id,tenant_id,store_id,client_code,status,data_permission,created_by_account_id)
          VALUES (96002,96002,1,96002,'admin','enabled','self',1)
          """);
      var draft = editDraft(id).put("ownerAccountId", COWORKER);
      ((com.fasterxml.jackson.databind.node.ObjectNode) draft.get("contact")).put("name","新下单人");
      identity(STORE, "admin", "all", PENDING, EDIT);
      mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isForbidden());
      identity(STORE, "admin", "all", PENDING, EDIT, terms);
      mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
      jdbc.update("UPDATE employees SET store_id=96001 WHERE id=96002");
      mvc.perform(get(BASE+"/cashier/owners").param("context", CONTEXT)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data[0].name").value("小李"));
      mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isOk());
      assertEquals(1, jdbc.queryForObject("""
          SELECT COUNT(*) FROM store_sales_orders o JOIN store_customers c ON c.id=o.customer_id
          WHERE o.id=? AND o.owner_account_id=96002 AND o.owner_name='小李' AND o.created_by_account_id=96001
            AND c.owner_account_id=96002 AND c.name='新下单人' AND c.phone='13800008888'
          """, Integer.class, id));
      assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE id=? AND owner_account_id=96001 AND name='王女士'", Integer.class, source));
      identity(STORE, "admin", "self", PENDING, EDIT, terms);
      mvc.perform(get(path+"/edit").param("context", CONTEXT)).andExpect(status().isForbidden());
      identity(STORE, "admin", "all", PENDING, EDIT, terms);
      var back = editDraft(id).put("ownerAccountId", ACTOR);
      mvc.perform(put(path).contentType("application/json").content(back.toString())).andExpect(status().isOk());
      assertEquals(source, jdbc.queryForObject("SELECT customer_id FROM store_sales_orders", Long.class));
      assertEquals("王女士", jdbc.queryForObject("SELECT name FROM store_customers WHERE id=?", String.class, source));
      assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    } finally {
      jdbc.update("DELETE FROM store_customers WHERE store_id=96001 AND owner_account_id=96002");
      jdbc.update("DELETE FROM employees WHERE id=96002");
      jdbc.update("DELETE FROM accounts WHERE id=96002");
    }
  }

  @Test void editChecksPermissionOwnerStoreStatusAndRollsBackCustomerWithOrder() throws Exception {
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT, SAMPLE))).andExpect(status().isOk());
    long id = jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class);
    String path = BASE+"/"+id;
    var draft = editDraft(id);
    identity(STORE,"admin","self",PENDING,CREATE);
    mvc.perform(get(path+"/edit").param("context",CONTEXT)).andExpect(status().isForbidden());
    mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isForbidden());
    identity(OTHER_STORE,"admin","all",PENDING,EDIT);
    mvc.perform(get(path+"/edit").param("context","1:96002:96001")).andExpect(status().isBadRequest());
    identity(STORE,"admin","self",PENDING,EDIT);
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder(CONTEXT,SAMPLE))).andExpect(status().isForbidden());
    jdbc.update("UPDATE store_sales_order_lines SET reserved_quantity=1");
    var replacement = draft.putArray("lines");
    replacement.addObject().put("name","替换").put("specification","灰").put("quantity",1).put("cents",10);
    ((com.fasterxml.jackson.databind.node.ObjectNode) draft.get("contact")).put("phone","13900004444");
    mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
    assertEquals("13800008888",jdbc.queryForObject("SELECT phone FROM store_customers WHERE store_id=96001",String.class));
    assertEquals("样品",jdbc.queryForObject("SELECT product_name FROM store_sales_order_lines",String.class));
    assertEquals("13800008888",jdbc.queryForObject("SELECT customer_phone FROM store_sales_orders",String.class));
    jdbc.update("UPDATE store_sales_orders SET customer_id=NULL");
    var unlinked = editDraft(id);
    unlinked.set("lines", replacement);
    ((com.fasterxml.jackson.databind.node.ObjectNode) unlinked.get("contact")).put("phone", "13900004444");
    mvc.perform(put(path).contentType("application/json").content(unlinked.toString())).andExpect(status().isBadRequest());
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    jdbc.update("UPDATE store_sales_orders SET owner_account_id=96002");
    mvc.perform(get(path+"/edit").param("context",CONTEXT)).andExpect(status().isForbidden());
    jdbc.update("UPDATE store_sales_orders SET owner_account_id=96001,status='confirmed'");
    mvc.perform(put(path).contentType("application/json").content(draft.toString())).andExpect(status().isBadRequest());
  }

  @Test void checkoutLinksBuyerNotRecipientAndKeepsCustomerAndOrderSnapshotsIndependent() throws Exception {
    String input = cashierOrder("1:96001:96001", SAMPLE);
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.found").value(false));
    assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001", Integer.class));
    for (String invalid : List.of(input.replace("王女士"," "),input.replace("李先生",""),input.replace("北滘镇8号",""),
        input.replace("13800001111",""),input.replace("13800008888",""),input.replace("440606",""),
        input.replace("\"ownerAccountId\":96001","\"ownerAccountId\":null"))) {
      mvc.perform(post(BASE).contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
    }
    mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
    var saved = jdbc.queryForMap("""
        SELECT o.customer_id,o.recipient_name,o.recipient_phone,o.delivery_region_code,o.delivery_detail,c.name,c.phone
        FROM store_sales_orders o JOIN store_customers c ON c.id=o.customer_id
        WHERE c.store_id=96001 AND c.owner_account_id=96001
        """);
    assertEquals("王女士", saved.get("name"));
    assertEquals("13800008888", saved.get("phone"));
    assertEquals("李先生", saved.get("recipient_name"));
    assertEquals("13800001111", saved.get("recipient_phone"));
    assertEquals("440606", saved.get("delivery_region_code"));
    assertEquals("北滘镇8号", saved.get("delivery_detail"));
    jdbc.update("UPDATE store_customers SET status='archived',remark='原备注' WHERE id=?",saved.get("customer_id"));
    String second = input.replace("0bea3683","0bea3684").replace("王女士","不同姓名");
    mvc.perform(post(BASE).contentType("application/json").content(second)).andExpect(status().isOk());
    mvc.perform(post(BASE).contentType("application/json").content(second)).andExpect(status().isOk());
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE customer_id=?",Integer.class,saved.get("customer_id")));
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE customer_name='不同姓名'",Integer.class));
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE id=? AND status='archived' AND remark='原备注' AND name='王女士'",Integer.class,saved.get("customer_id")));
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("王女士"))
        .andExpect(jsonPath("$.data.purchases").value(2));
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK.replace("1:96001","1:96002")))
        .andExpect(status().isForbidden());
    identity(OTHER_STORE, "admin", "all", CREATE);
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK.replace("1:96001","1:96002")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.found").value(false));
    identity(STORE, "admin", "all", PENDING);
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK)).andExpect(status().isForbidden());
  }

  @Test void ambiguousHistoricalPhonesCannotBeSilentlyLinked() throws Exception {
    jdbc.update("""
        INSERT INTO store_customers(tenant_id,store_id,owner_account_id,phone,name,remark,requirement)
        VALUES (1,96001,96001,'13800008888','甲','',''),(1,96001,96001,'13800008888','乙','','')
        """);
    mvc.perform(post(BASE+"/cashier/customer").contentType("application/json").content(CHECK))
        .andExpect(status().isBadRequest());
    mvc.perform(post(BASE).contentType("application/json").content(cashierOrder("1:96001:96001", SAMPLE)))
        .andExpect(status().isBadRequest());
    assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders",Integer.class));
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001",Integer.class));
  }

  @Test void concurrentCheckoutCreatesOnlyOneCustomer() throws Exception {
    try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var start = new java.util.concurrent.CyclicBarrier(2);
      java.util.concurrent.Callable<Void> place = () -> {
        identity(STORE, "admin", "all", CREATE);
        try {
          int index = start.await(10, java.util.concurrent.TimeUnit.SECONDS);
          String input = cashierOrder("1:96001:96001", SAMPLE).replace("0bea3683","0bea368"+index);
          mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
          return null;
        } finally {
          SecurityContextHolder.clearContext();
        }
      };
      for (var result : executor.invokeAll(List.of(place,place))) result.get();
    }
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_customers WHERE store_id=96001",Integer.class));
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE customer_id IS NOT NULL",Integer.class));
  }

  private String confirmationInput() throws Exception {
    String body = mvc.perform(get(BASE)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    String version = new com.fasterxml.jackson.databind.ObjectMapper().readTree(body)
        .at("/data/items/0/version").asText();
    return """
        {"context":"1:96001:96001","version":"%s"}
        """.formatted(version);
  }

  private String pendingSale(int cents) throws Exception {
    String input = cashierOrder("1:96001:96001", """
        {"name":"现场样品","specification":"白色","cents":%d,"quantity":2,"customized":true}
        """.formatted(cents));
    mvc.perform(post(BASE).contentType("application/json").content(input)).andExpect(status().isOk());
    return BASE + "/" + jdbc.queryForObject("SELECT id FROM store_sales_orders", Long.class) + "/confirm";
  }

  @Test void confirmationChecksSnapshotTwiceAndRecordsOnlyOneUnpaidSale() throws Exception {
    String path = pendingSale(1234);
    // There is no corresponding live merchandise or stock.
    jdbc.update("UPDATE store_sales_order_lines SET source_type='finished',source_product_id=888,source_sku_id=999,manual_entry=0");
    identity(STORE, "admin", "self", PENDING, "store.order-management.sales.pending.confirm");
    String input = confirmationInput();
    mvc.perform(post(path + "/check").contentType("application/json").content(input))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.issues").isEmpty())
        .andExpect(jsonPath("$.data.confirmed").value(false));
    assertEquals("pending", jdbc.queryForObject("SELECT status FROM store_sales_orders", String.class));
    jdbc.update("UPDATE store_sales_orders SET updated_at=DATE_ADD(updated_at,INTERVAL 1 SECOND)");
    mvc.perform(post(path).contentType("application/json").content(input))
        .andExpect(jsonPath("$.data.warning").value("订单信息已发生变化，请重新核对后再确认订单"));
    String fresh = confirmationInput();
    mvc.perform(post(path).contentType("application/json").content(fresh))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.confirmed").value(true));
    mvc.perform(post(path).contentType("application/json").content(fresh))
        .andExpect(jsonPath("$.data.warning").value("该订单已确认，请刷新列表"));
    assertEquals(1, jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders WHERE status='confirmed' AND confirmed_amount=24.68
        AND confirmed_by_account_id=96001 AND status_at=confirmed_at AND net_received_amount=0
        AND confirmation_log->>'$.action'='确认订单'
        """, Integer.class));
    assertEquals(0, jdbc.queryForObject("SELECT reserved_quantity FROM store_sales_order_lines", Integer.class));
    mvc.perform(get(path.replace("/confirm","/edit")).param("context","1:96001:96001"))
        .andExpect(status().isForbidden());
  }

  @Test void confirmationReportsAllFieldsWithoutWritingAndRejectsUnauthorizedRequests() throws Exception {
    String path = pendingSale(0);
    jdbc.update("UPDATE store_sales_orders SET customer_name=NULL,recipient_phone=' ',delivery_detail=NULL,total_amount=5");
    jdbc.update("UPDATE store_sales_order_lines SET specification='',line_amount=1");
    String input = confirmationInput();
    for (String target : List.of(path + "/check", path)) {
      identity(STORE, "admin", "all", PENDING);
      mvc.perform(post(target).contentType("application/json").content(input)).andExpect(status().isForbidden());
      identity(OTHER_STORE, "admin", "all", "all");
      mvc.perform(post(target).contentType("application/json").content(input.replace("1:96001:", "1:96002:")))
          .andExpect(status().isForbidden());
      identity(STORE, "admin", "all", "all");
      mvc.perform(post(target).contentType("application/json").content(input)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.issues[*].field").value(org.hamcrest.Matchers.containsInAnyOrder(
              "buyerName","recipientPhone","detail","specification","amount","total")))
          .andExpect(jsonPath("$.data.confirmed").value(false));
    }
    assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders WHERE status='pending' AND confirmation_log IS NULL", Integer.class));
    jdbc.update("UPDATE store_sales_orders SET owner_account_id=96002");
    identity(STORE, "admin", "self", "all");
    mvc.perform(post(path).contentType("application/json").content(input)).andExpect(status().isForbidden());
  }

  @Test void simultaneousConfirmationsOnlyHaveOneWinner() throws Exception {
    String path = pendingSale(100);
    String input = confirmationInput();
    var barrier = new java.util.concurrent.CyclicBarrier(2);
    java.util.concurrent.Callable<Boolean> action = () -> {
      identity(STORE, "admin", "all", PENDING, "store.order-management.sales.pending.confirm");
      try {
        barrier.await(10, java.util.concurrent.TimeUnit.SECONDS);
        String body = mvc.perform(post(path).contentType("application/json").content(input))
            .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return new com.fasterxml.jackson.databind.ObjectMapper().readTree(body).at("/data/confirmed").asBoolean();
      } finally {
        SecurityContextHolder.clearContext();
      }
    };
    try (var executor = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var responses = executor.invokeAll(List.of(action, action));
      assertTrue(responses.get(0).get() ^ responses.get(1).get());
    }
  }

  @Test void zeroPriceAndDisabledCatalogServiceDoNotBlockConfirmation() throws Exception {
    String path = pendingSale(0);
    jdbc.update("UPDATE store_sales_order_lines SET source_type='service',source_product_id=999,specification='',manual_entry=0");
    String input = confirmationInput();
    mvc.perform(post(path).contentType("application/json").content(input))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.confirmed").value(true));
    mvc.perform(get(path.replace("/confirm","/edit")).param("context","1:96001:96001"))
        .andExpect(status().isBadRequest());
  }

  private static String cashierOrder(String context, String lines) {
    return """
        {"context":"%s","requestId":"0bea3683-a7e2-45c8-ba3c-934fe9526348","note":"待电话确认送货","lines":[%s],
         "ownerAccountId":96001,"contact":{"name":"王女士","phone":"13800008888","recipientName":"李先生",
         "recipientPhone":"13800001111","regionCode":"440606","region":"广东省佛山市顺德区","detail":"北滘镇8号"}}
        """.formatted(context, lines);
  }

  @Test void statusCountsOwnersAndLinesRespectStoreAndOwnerPermissions() throws Exception {
    order(1, STORE, ACTOR, "XS-OWN", "pending", "2026-10-11 08:00:00", 0);
    order(2, STORE, COWORKER, "XS-TEAM", "pending", "2026-10-11 09:00:00", 0);
    order(3, STORE, ACTOR, "XS-OTHER-STATUS", "shipped", "2026-10-11 09:00:00", 0);
    order(4, OTHER_STORE, ACTOR, "XS-OTHER-STORE", "pending", "2026-10-11 10:00:00", 0);
    line(1, 0, 0);
    line(4, 1, 0);
    order(5, STORE, ACTOR, "XS-OTHER-TENANT", "pending", "2026-10-11 11:00:00", 0);
    jdbc.update("UPDATE store_sales_orders SET tenant_id=2 WHERE id=960005");
    identity(STORE, "admin", "self", PENDING);

    mvc.perform(get(BASE).param("storeId", Long.toString(OTHER_STORE))).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.statuses.length()").value(1))
        .andExpect(jsonPath("$.data.statuses[0].count").value(1))
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.owners.length()").value(1))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-OWN"))
        .andExpect(jsonPath("$.data.items[0].phone").value("138****2222"))
        .andExpect(jsonPath("$.data.items[0].lines[0].manualEntry").value(false))
        .andExpect(jsonPath("$.data.items[0].lines[0].customized").value(false))
        .andExpect(jsonPath("$.data.items[0].lines[0].name").value("商品快照"));
    mvc.perform(get(BASE).param("status", "shipped")).andExpect(status().isForbidden());
    mvc.perform(get(BASE).param("owner", Long.toString(COWORKER)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));

    identity(STORE, "admin", "all", PENDING);
    mvc.perform(get(BASE)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(2))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-TEAM"))
        .andExpect(jsonPath("$.data.owners.length()").value(2));
  }

  @Test void allOrdersCombineOnlyGrantedRowsBeforeFilteringAndPaging() throws Exception {
    order(1, STORE, ACTOR, "XS-FIRST", "pending", "2026-10-10 08:00:00", 0);
    order(2, STORE, ACTOR, "XS-SECOND", "shipped", "2026-10-11 09:00:00", 30);
    order(3, STORE, COWORKER, "XS-TEAM", "pending", "2026-10-12 10:00:00", 0);
    order(4, STORE, ACTOR, "XS-HIDDEN", "completed", "2026-10-13 11:00:00", 0);
    order(5, OTHER_STORE, ACTOR, "XS-OTHER", "shipped", "2026-10-14 11:00:00", 0);
    line(1, 0, 0);
    line(2, 1, 0);
    identity(STORE, "admin", "self", PENDING, SHIPPED);
    mvc.perform(get(BASE).param("status", "all").param("storeId", Long.toString(OTHER_STORE)))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("all"))
        .andExpect(jsonPath("$.data.statuses[*].status").value(org.hamcrest.Matchers.contains("pending", "shipped")))
        .andExpect(jsonPath("$.data.total").value(2)).andExpect(jsonPath("$.data.owners.length()").value(1))
        .andExpect(jsonPath("$.data.items[*].number").value(org.hamcrest.Matchers.contains("XS-SECOND", "XS-FIRST")))
        .andExpect(jsonPath("$.data.items[*].status").value(org.hamcrest.Matchers.contains("shipped", "pending")));
    mvc.perform(get(BASE).param("status", "all").param("pageSize", "1").param("page", "2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-FIRST"));
    mvc.perform(get(BASE).param("status", "all").param("keyword", "SECOND").param("owner", Long.toString(ACTOR))
        .param("payment", "partial").param("warning", "restock").param("start", "2026-10-11").param("end", "2026-10-11"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-SECOND"))
        .andExpect(jsonPath("$.data.statuses[0].count").value(1))
        .andExpect(jsonPath("$.data.statuses[1].count").value(1));
    mvc.perform(get(BASE).param("status", "all").param("shipment", "partial")).andExpect(status().isBadRequest());
    identity(STORE, "admin", "all", PENDING);
    mvc.perform(get(BASE).param("status", "all")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.items[*].number").value(org.hamcrest.Matchers.contains("XS-TEAM", "XS-FIRST")));
    identity(STORE, "admin", "all", CREATE);
    mvc.perform(get(BASE).param("status", "all")).andExpect(status().isForbidden());
  }

  @Test void statusDefaultAndScopedFiltersUseRealRowsAndStablePagination() throws Exception {
    order(1, STORE, ACTOR, "XS-A", "shipped", "2026-10-10 23:59:59.999", 40);
    order(2, STORE, ACTOR, "XS-B", "shipped", "2026-10-11 00:00:00", 100);
    order(3, STORE, ACTOR, "XS-C", "shipped", "2026-10-11 00:00:00", 25);
    line(1, 1, 0);
    line(2, 2, 0);
    line(3, 1, 1);
    identity(STORE, "admin", "all", SHIPPED);
    mvc.perform(get(BASE).param("pageSize", "1").param("page", "2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("shipped"))
        .andExpect(jsonPath("$.data.total").value(3))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-B"));
    mvc.perform(get(BASE).param("keyword", "1381111").param("start", "2026-10-10")
            .param("end", "2026-10-10").param("payment", "partial")
            .param("shipment", "partial").param("warning", "restock"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.statuses[0].count").value(3))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-A"))
        .andExpect(jsonPath("$.data.items[0].outstanding").value(60))
        .andExpect(jsonPath("$.data.items[0].quantity").value(2))
        .andExpect(jsonPath("$.data.items[0].pending").value(1))
        .andExpect(jsonPath("$.data.items[0].warnings[1]").value("late"));
    mvc.perform(get(BASE).param("shipment", "full").param("payment", "paid"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.items[0].number").value("XS-B"));
    mvc.perform(get(BASE).param("pageSize", "0")).andExpect(status().isBadRequest());
    mvc.perform(get(BASE).param("warning", "unknown")).andExpect(status().isBadRequest());
    mvc.perform(get(BASE).param("start", "2026-10-11").param("end", "2026-10-10"))
        .andExpect(status().isBadRequest());
  }

  @Test void acceptedServicesCountOnceThroughCompletionAndCancelledServicesDoNotCount() throws Exception {
    order(1, STORE, ACTOR, "XS-SERVICE", "shipped", "2026-10-11 00:00:00", 100);
    line(1, 2, 0); // two active physical units, both shipped, legacy source_type is null
    jdbc.update("""
        INSERT INTO store_sales_order_lines
          (order_id,sku,product_name,unit_price,line_amount,quantity,cancelled_quantity,source_type,service_status)
        VALUES (960001,'S1','安装',0,0,1,0,'service',NULL),
               (960001,'S2','配送',0,0,1,1,'service','accepted')
        """);
    identity(STORE, "admin", "all", SHIPPED);
    mvc.perform(get(BASE).param("shipment", "partial")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.items[0].quantity").value(3))
        .andExpect(jsonPath("$.data.items[0].shipped").value(2))
        .andExpect(jsonPath("$.data.items[0].pending").value(1))
        .andExpect(jsonPath("$.data.items[0].lines[0].serviceStatus").doesNotExist())
        .andExpect(jsonPath("$.data.items[0].lines[1].serviceStatus").value("not_started"))
        .andExpect(jsonPath("$.data.items[0].lines[2].shipped").value(0));
    assertThrows(org.springframework.dao.DataAccessException.class, () -> jdbc.update(
        "UPDATE store_sales_order_lines SET service_status='scheduling' WHERE order_id=960001 AND sku='SKU-1'"));
    jdbc.update("UPDATE store_sales_order_lines SET service_status='scheduling' WHERE order_id=960001 AND sku='S1'");
    mvc.perform(get(BASE).param("shipment", "partial")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.items[0].shipped").value(2))
        .andExpect(jsonPath("$.data.items[0].pending").value(1))
        .andExpect(jsonPath("$.data.items[0].lines[1].serviceStatus").value("scheduling"))
        .andExpect(jsonPath("$.data.items[0].lines[1].shipped").value(0))
        .andExpect(jsonPath("$.data.items[0].lines[1].pending").value(1));
    mvc.perform(get(BASE).param("shipment", "full")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(0));
    for (String state : List.of("accepted", "in_progress", "completed")) {
      jdbc.update("UPDATE store_sales_order_lines SET service_status=? WHERE order_id=960001 AND sku='S1'", state);
      mvc.perform(get(BASE).param("shipment", "full")).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.items[0].shipped").value(3))
          .andExpect(jsonPath("$.data.items[0].pending").value(0))
          .andExpect(jsonPath("$.data.items[0].warnings").isEmpty())
          .andExpect(jsonPath("$.data.items[0].lines[1].serviceStatus").value(state))
          .andExpect(jsonPath("$.data.items[0].lines[1].shipped").value(1));
      mvc.perform(get(BASE).param("shipment", "partial")).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.total").value(0));
    }
    assertEquals(0, jdbc.queryForObject(
        "SELECT shipped_quantity FROM store_sales_order_lines WHERE order_id=960001 AND sku='S1'", Integer.class));
  }

  @Test void unauthorizedIdentityCannotReadSalesData() throws Exception {
    identity(STORE, "admin", "all", "store.order-management.sales.pending.create");
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
    identity(STORE, "admin", "none", PENDING);
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
    identity(STORE, "supply-chain", "all", "all");
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
    identity(96003L, "admin", "all", "all");
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
    identity(null, "admin", "all", "all");
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
    identity(STORE, "admin", "all", "all");
    jdbc.update("UPDATE stores SET status='disabled' WHERE id=?", STORE);
    mvc.perform(get(BASE)).andExpect(status().isForbidden());
  }

  @Test void existingStoreExitRegistryIncludesNewPrivateRecordsAndScope() {
    exitCoverage.verify();
    order(1, STORE, ACTOR, "XS-OWN", "pending", "2026-10-10 00:00:00", 0);
    order(2, OTHER_STORE, COWORKER, "XS-OTHER", "pending", "2026-10-10 00:00:00", 0);
    line(1, 0, 0);
    line(2, 0, 0);
    var scope = StoreExitScope.capture(jdbc, STORE, 1L);
    var modules = exitModules.modules().stream().filter(module -> module.id().startsWith("sales-orders")).toList();
    assertEquals(List.of("sales-orders-lines", "sales-orders"), modules.stream().map(module -> module.id()).toList());
    for (var module : modules) {
      module.execute(jdbc, scope);
      module.verify(jdbc, scope);
    }
    assertEquals(List.of(960002L), jdbc.queryForList("SELECT id FROM store_sales_orders", Long.class));
    assertEquals(List.of(960002L), jdbc.queryForList("SELECT order_id FROM store_sales_order_lines", Long.class));
  }

  private static final String RECEIPTS = BASE + "/960001/receipts";

  private String receiptSetup() throws Exception {
    order(1, STORE, ACTOR, "XS-R1", "confirmed", "2026-12-01 09:01:00", 20);
    line(1, 0, 0);
    jdbc.update("""
        INSERT INTO store_payment_names(id,tenant_id,store_id,name,enabled) VALUES
        (97001,1,96001,'定金',1),(97002,1,96001,'进度款',1),(97003,1,96002,'尾款',1),(97004,1,96001,'全款',0)
        """);
    var response = mvc.perform(get(RECEIPTS + "/context").param("context", CONTEXT))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.received").value("20.00"))
        .andExpect(jsonPath("$.data.phone").value("138****2222"))
        .andExpect(jsonPath("$.data.lines[0].quantity").value(2)).andReturn();
    return com.jayway.jsonpath.JsonPath.read(response.getResponse().getContentAsString(), "$.data.version");
  }

  private String receiptBody(String version, String amount, String proof) {
    return """
        {"context":"1:96001:96001","requestId":"%s","version":"%s","remark":"同笔登记",
        "items":[{"paymentNameId":"97001","version":1,"amount":"30.01","receivedAt":"2026-12-02 10:08",
        "channel":"微信","proofIds":[%s]},{"paymentNameId":"97002","version":1,"amount":"%s",
        "receivedAt":"2026-12-04 15:07","channel":"银行转账","proofIds":[]}]}
        """.formatted(java.util.UUID.randomUUID(), version, proof, amount);
  }

  @Test void receiptsKeepOpeningBalanceAndBindPrivateProofOnce() throws Exception {
    var version = receiptSetup();
    var file = new MockMultipartFile("file", "receipt.pdf", "application/pdf", new byte[]{1, 2, 3});
    var upload = mvc.perform(multipart(RECEIPTS + "/proofs").file(file).param("context", CONTEXT))
        .andExpect(status().isOk()).andReturn();
    String proof = com.jayway.jsonpath.JsonPath.read(upload.getResponse().getContentAsString(), "$.data");
    String body = receiptBody(version, "49.99", proof);
    mvc.perform(post(RECEIPTS).contentType("application/json").content(body)).andExpect(status().isOk());
    mvc.perform(post(RECEIPTS).contentType("application/json").content(body)).andExpect(status().isBadRequest());
    assertEquals(100, jdbc.queryForObject("SELECT net_received_amount FROM store_sales_orders WHERE id=960001", Integer.class));
    assertEquals(2, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_order_receipts WHERE order_id=960001 AND remark='同笔登记'", Integer.class));
    assertEquals("定金", jdbc.queryForObject("""
        SELECT p.payment_name FROM store_sales_order_receipts p JOIN media_references r ON r.business_id=p.id
        JOIN media_assets a ON a.id=r.media_id WHERE r.business_domain='STORE_RECEIPT_PROOF' AND r.media_id=?
        AND a.access_level='store-receipt' AND a.status='active' AND p.received_at='2026-12-02 10:08:00'
        """, String.class, proof));
    assertTrue(exitCoverage.verify() != null);
  }

  @Test void invalidBatchesAreAtomicAndCannotBorrowAnotherStoreOrPermission() throws Exception {
    var version = receiptSetup();
    String ok = receiptBody(version, "49.99", "");
    String over = receiptBody(version, "50.00", "");
    mvc.perform(post(RECEIPTS).contentType("application/json").content(over)).andExpect(status().isBadRequest())
        .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.header().string("X-Zdm-Invalid-Field", "items[1].amount"));
    for (String invalid : List.of(ok.replace("97002", "97001"), ok.replace("97002", "97003"),
        ok.replace("97002", "97004"), ok.replace("49.99", "0"), ok.replace("49.99", "0.011"),
        ok.replace("银行转账", "无效"), ok.replace("15:07", "25:07"), ok.replace("同笔登记", "字".repeat(201)),
        receiptBody(version, "1", "1,2,3,4,5,6"), receiptBody(version, "1", "99999999"),
        receiptBody("stale", "1", ""))) {
      mvc.perform(post(RECEIPTS).contentType("application/json").content(invalid)).andExpect(status().isBadRequest());
    }
    identity(STORE, "admin", "all", "store.order-management.sales.confirmed.view");
    mvc.perform(post(RECEIPTS).contentType("application/json").content(ok)).andExpect(status().isForbidden());
    identity(OTHER_STORE, "admin", "all", "all");
    mvc.perform(post(RECEIPTS).contentType("application/json").content(ok.replace(CONTEXT, "1:96002:96001")))
        .andExpect(status().isForbidden());
    identity(STORE, "admin", "self", "all");
    jdbc.update("UPDATE store_sales_orders SET owner_account_id=96002 WHERE id=960001");
    mvc.perform(post(RECEIPTS).contentType("application/json").content(ok)).andExpect(status().isForbidden());
    jdbc.update("UPDATE store_sales_orders SET owner_account_id=96001,status='cancelled' WHERE id=960001");
    mvc.perform(post(RECEIPTS).contentType("application/json").content(ok)).andExpect(status().isBadRequest());
    assertEquals(20, jdbc.queryForObject("SELECT net_received_amount FROM store_sales_orders WHERE id=960001", Integer.class));
    assertEquals(0, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_order_receipts", Integer.class));
  }

  @Test void concurrentReceiptsCannotSpendTheSameBalance() throws Exception {
    String version = receiptSetup();
    var start = new java.util.concurrent.CyclicBarrier(2);
    java.util.concurrent.Callable<Integer> pay = () -> {
      identity(STORE, "admin", "all", "all");
      try {
        start.await(10, java.util.concurrent.TimeUnit.SECONDS);
        return mvc.perform(post(RECEIPTS).contentType("application/json").content(receiptBody(version, "20", "")))
            .andReturn().getResponse().getStatus();
      } finally {
        SecurityContextHolder.clearContext();
      }
    };
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var a = pool.submit(pay);
      var b = pool.submit(pay);
      assertEquals(List.of(200, 400), java.util.stream.Stream.of(a.get(), b.get()).sorted().toList());
    }
    assertEquals("70.01", jdbc.queryForObject("SELECT net_received_amount FROM store_sales_orders WHERE id=960001", String.class));
  }
}

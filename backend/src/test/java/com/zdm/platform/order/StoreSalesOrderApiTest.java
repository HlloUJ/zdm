package com.zdm.platform.order;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertInstanceOf;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.storeexit.StoreExitCoverage;
import com.zdm.platform.storeexit.StoreExitRegistry;
import com.zdm.platform.storeexit.StoreExitScope;
import com.zdm.platform.support.MySqlTestDatabase;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.HttpRequestMethodNotSupportedException;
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
  private static final String SHIPPED = "store.order-management.sales.shipped.view";
  @Container private static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create()
      .withDatabaseName("sales_order_test").withUsername("test").withPassword("test");

  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }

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
    identity(STORE, "admin", "all", "all");
  }

  @AfterEach void clearFixtures() {
    SecurityContextHolder.clearContext();
    jdbc.update("DELETE FROM store_sales_order_lines WHERE order_id BETWEEN 960001 AND 960005");
    jdbc.update("DELETE FROM store_sales_orders WHERE id BETWEEN 960001 AND 960005");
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

  @Test void emptyDatabaseHasFiveZeroCountsAndReadOnlyRoute() throws Exception {
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_order_lines", Long.class));
    mvc.perform(get(BASE)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("pending"))
        .andExpect(jsonPath("$.data.statuses.length()").value(5))
        .andExpect(jsonPath("$.data.statuses[0].count").value(0))
        .andExpect(jsonPath("$.data.items").isEmpty())
        .andExpect(jsonPath("$.data.total").value(0))
        .andExpect(jsonPath("$.data.owners").isEmpty());
    var rejected = assertInstanceOf(HttpRequestMethodNotSupportedException.class,
        mvc.perform(post(BASE)).andReturn().getResolvedException());
    assertTrue(rejected.getSupportedHttpMethods().contains(HttpMethod.GET));
    assertEquals(0L, jdbc.queryForObject("SELECT COUNT(*) FROM store_sales_orders", Long.class));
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
}

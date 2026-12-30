package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.zdm.platform.support.SpringContainerTestSupport;
import com.zdm.platform.security.CurrentIdentity;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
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
class SupplyInventoryApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("supply_inventory_test").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired private MockMvc mvc;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private FinishedProductMapper finishedProducts;
  @Autowired private AccessoryProductMapper accessories;
  @Autowired private FinishedProductVariantMapper finishedVariants;
  @Autowired private AccessoryProductVariantMapper accessoryVariants;
  @Autowired private org.apache.ibatis.session.SqlSession session;
  private void as(String client, String scope, String... permissions) {
    var identity = new CurrentIdentity(1L, 1L, 1L, 1L, client, null, null, "采购甲", scope,
        List.of("OPERATOR"), List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  @AfterEach void clear() { SecurityContextHolder.clearContext(); }

  private static final String API = "/api/admin/supply-inventory/";
  private static final String RECEIPT = """
      {"revision":0,"action":"入库","lines":[
        {"siteRef":"warehouse:98001","purchased":true,"quantity":7,"note":"核对"},
        {"siteRef":"warehouse:98001","purchased":false,"quantity":2,"providerKey":"supplier:98003"},
        {"siteRef":"warehouse:98002","purchased":true,"quantity":1}]}
      """;

  private String prefix(String kind) {
    return "supply-chain." + (kind.equals("finished") ? "finished-stock" : "accessory") + "-inventory.";
  }

  private void setup(String kind) {
    var p = prefix(kind);
    as("supply-chain", "self", p+"view", p+"detail", p+"inbound", p+"outbound",
        p+"count", p+"transfer", p+"purchase-change", p+"history", p+"orders");
    jdbc.update("INSERT INTO " + kind + "_products(id,name,sku,source_status,status,created_by_account_id,total_stock)"
        + " VALUES(98000,'库存样品','inventory-98000','warehouse','warehouse',1,0)");
    jdbc.update("INSERT INTO " + kind + "_product_variants(id," + kind + "_product_id,variant_label,stock,spec_deleted)"
        + " VALUES(98001,98000,'样品甲',0,FALSE),(98002,98000,'样品乙',0,FALSE)");
    jdbc.update("""
        INSERT INTO supply_warehouses (id,name,code,address,created_by_account_id)
        VALUES (98001,'南仓','inv-s','南区',1),(98002,'北仓','inv-n','北区',1)
        """);
    jdbc.update("INSERT INTO suppliers(id,name,owner_scope,owner_id,created_by_account_id)"
        + " VALUES(98003,'测试工厂','platform',0,1)");
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void firstReceiptNeverAddsLegacySiblingStock(String kind) throws Exception {
    setup(kind);
    jdbc.update("UPDATE " + kind + "_products SET total_stock=40,inventory_opened=FALSE WHERE id=98000");
    jdbc.update("UPDATE " + kind + "_product_variants SET stock=20,inventory_opened=FALSE WHERE id IN (98001,98002)");
    synced(kind, 20, 40);
    assertCatalogStock(kind, 0, 0);
    assertThat(StoreSupply.soldOut(jdbc.queryForMap(StoreSupply.projection(kind) + " WHERE p.id=98000"))).isTrue();

    save(kind, RECEIPT).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(10));
    session.clearCache();
    synced(kind, 10, 10);
    assertCatalogStock(kind, 10, 10);
    assertThat(StoreSupply.soldOut(jdbc.queryForMap(StoreSupply.projection(kind) + " WHERE p.id=98000"))).isFalse();
    assertThat(jdbc.queryForObject("SELECT stock FROM " + kind + "_product_variants WHERE id=98002", Integer.class))
        .isEqualTo(20);
  }

  private void assertCatalogStock(String kind, int quantity, int total) {
    if ("finished".equals(kind)) {
      assertThat(finishedProducts.selectById(98000L).getTotalStock()).isEqualTo(total);
      assertThat(finishedVariants.selectById(98001L).getStock()).isEqualTo(quantity);
      assertThat(finishedVariants.selectById(98002L).getStock()).isZero();
    } else {
      assertThat(accessories.selectById(98000L).getTotalStock()).isEqualTo(total);
      assertThat(accessoryVariants.selectById(98001L).getStock()).isEqualTo(quantity);
      assertThat(accessoryVariants.selectById(98002L).getStock()).isZero();
    }
  }

  private long revision(String kind) {
    return jdbc.queryForObject("SELECT COALESCE(MAX(id),0) FROM supply_inventory_changes WHERE product_kind=? AND sku_id=98001",
        Long.class, kind);
  }

  private void synced(String kind, int quantity, int total) {
    assertThat(jdbc.queryForObject("SELECT stock FROM " + kind + "_product_variants WHERE id=98001", Integer.class))
        .isEqualTo(quantity);
    assertThat(jdbc.queryForObject("SELECT total_stock FROM " + kind + "_products WHERE id=98000", Integer.class))
        .isEqualTo(total);
  }

  private org.springframework.test.web.servlet.ResultActions save(String kind, String body) throws Exception {
    return mvc.perform(post(API + kind + "/98001").contentType("application/json").content(body));
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void receiptsAreRecordedOncePerSiteAndSubmission(String kind) throws Exception {
    setup(kind);
    String url = API + kind + "/98001/history";
    save(kind, """
        {"revision":0,"action":"入库","lines":[
          {"siteRef":"warehouse:98001","purchased":true,"quantity":10,"note":"同一批"},
          {"siteRef":"warehouse:98001","purchased":false,"quantity":10,"providerKey":"supplier:98003","note":"同一批"}]}
        """).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(20));
    long first = revision(kind);
    allocation(position(kind, ""), 10, 0);
    allocation(position(kind, "supplier:98003"), 10, 0);
    mvc.perform(get(url)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records.length()").value(1))
        .andExpect(jsonPath("$.data.records[0].warehouse").value("南仓"))
        .andExpect(jsonPath("$.data.records[0].before").value(0))
        .andExpect(jsonPath("$.data.records[0].after").value(20))
        .andExpect(jsonPath("$.data.records[0].receiptPurchasedQuantity").value(10))
        .andExpect(jsonPath("$.data.records[0].provider").value("测试工厂"))
        .andExpect(jsonPath("$.data.records[0].note").value("同一批"));

    // Same note and site in another submit. The two parts are reversed and separated by a second site.
    save(kind, """
        {"revision":%d,"action":"入库","lines":[
          {"siteRef":"warehouse:98001","purchased":false,"quantity":3,"providerKey":"supplier:98003","note":"同一批"},
          {"siteRef":"warehouse:98002","purchased":true,"quantity":4,"note":"北门"},
          {"siteRef":"warehouse:98001","purchased":true,"quantity":2,"note":"同一批"}]}
        """.formatted(first)).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(29));
    synced(kind, 29, 29);
    allocation(position(kind, ""), 12, 0);
    allocation(position(kind, "supplier:98003"), 13, 0);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM supply_inventory_changes WHERE product_kind=? AND sku_id=98001",
        Integer.class, kind)).isEqualTo(3);
    mvc.perform(get(url).param("action","入库").param("pageSize","2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(3))
        .andExpect(jsonPath("$.data.records.length()").value(2))
        .andExpect(jsonPath("$.data.records[0].warehouse").value("北仓"))
        .andExpect(jsonPath("$.data.records[0].before").value(0))
        .andExpect(jsonPath("$.data.records[0].after").value(4))
        .andExpect(jsonPath("$.data.records[0].receiptPurchasedQuantity").doesNotExist())
        .andExpect(jsonPath("$.data.records[1].warehouse").value("南仓"))
        .andExpect(jsonPath("$.data.records[1].before").value(20))
        .andExpect(jsonPath("$.data.records[1].after").value(25))
        .andExpect(jsonPath("$.data.records[1].receiptPurchasedQuantity").value(2))
        .andExpect(jsonPath("$.data.records[1].provider").value("测试工厂"));
    mvc.perform(get(url).param("page","2").param("pageSize","2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records.length()").value(1))
        .andExpect(jsonPath("$.data.records[0].id").value(first));
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void movesAreAtomicAndUseLocationTotals(String kind) throws Exception {
    setup(kind);
    var url = API + kind + "/98001";
    mvc.perform(get(API + kind).param("keyword","库存样品"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.products.total").value(2))
        .andExpect(jsonPath("$.data.balances").isEmpty());
    mvc.perform(get(url).param("receipt","true")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.directory.sites").isNotEmpty());
    synced(kind,0,0);
    save(kind, RECEIPT).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(10));
    synced(kind,10,10);
    long source = jdbc.queryForObject("SELECT id FROM supply_inventory_balances WHERE sku_id=98001 AND product_kind=?"
        + " AND site_ref='warehouse:98001' AND provider_ref=''", Long.class,kind);
    jdbc.update("INSERT INTO supply_inventory_holds(balance_id,order_no,order_store,responsible,phone,quantity)"
        + " VALUES(?,'XS99','测试门店','负责人','10000000001',2)",source);
    mvc.perform(get(url)).andExpect(status().isOk()).andExpect(jsonPath("$.data.holds[0].store").value("测试门店"));
    save(kind, """
        {"revision":%d,"action":"调拨","lines":[{"balanceId":%d,"quantity":3,"siteRef":"warehouse:98002"}]}
        """.formatted(revision(kind),source)).andExpect(status().isOk());
    synced(kind,10,10);
    mvc.perform(get(url+"/history").param("action","调拨")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.records[0].before").value(9))
        .andExpect(jsonPath("$.data.records[0].after").value(6))
        .andExpect(jsonPath("$.data.records[0].targetBefore").value(1))
        .andExpect(jsonPath("$.data.records[0].targetAfter").value(4));
    save(kind, """
        {"revision":%d,"action":"出库","lines":[{"balanceId":%d,"quantity":2}]}
        """.formatted(revision(kind),source)).andExpect(status().isOk());
    synced(kind,8,8);
    save(kind, """
        {"revision":%d,"action":"盘点","lines":[{"balanceId":%d,"quantity":0}]}
        """.formatted(revision(kind),source)).andExpect(status().isOk());
    synced(kind,6,6);
    mvc.perform(post(API + kind + "/98002").contentType("application/json").content(RECEIPT))
        .andExpect(status().isOk());
    synced(kind,6,16);
    save(kind, RECEIPT).andExpect(status().isBadRequest());
    synced(kind,6,16);
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void restrictsPermissionsAndRejectsIncompleteInputs(String kind) throws Exception {
    setup(kind);
    save(kind, RECEIPT.replace("supplier:98003", "supplier:98765")).andExpect(status().isBadRequest());
    String p = prefix(kind);
    as("supply-chain","self",p+"view");
    save(kind, RECEIPT).andExpect(status().isForbidden());
    mvc.perform(get(API + kind + "/98001")).andExpect(status().isForbidden());
    mvc.perform(get(API + (kind.equals("finished")?"accessory":"finished"))).andExpect(status().isForbidden());
    as("supply-chain","self",p+"view",p+"inbound");
    jdbc.update("UPDATE " + kind + "_products SET created_by_account_id=NULL WHERE id=98000");
    mvc.perform(get(API + kind).param("keyword","库存样品")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.products.total").value(0));
    save(kind, RECEIPT).andExpect(status().isBadRequest());
    as("store","all",p+"view");
    mvc.perform(get(API + kind)).andExpect(status().isForbidden());
    synced(kind,0,0);
  }
  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void dispatchCapsEveryOpeningBalanceAcrossRoutesAndKeepsPurchaseIdentity(String kind) throws Exception {
    setup(kind);
    save(kind, RECEIPT).andExpect(status().isOk());
    long paid = position(kind, "");
    long unpaid = position(kind, "supplier:98003");
    long north = jdbc.queryForObject("""
        SELECT id FROM supply_inventory_balances
        WHERE product_kind=? AND sku_id=98001 AND site_ref='warehouse:98002'
        """, Long.class, kind);
    jdbc.update("INSERT INTO supply_inventory_holds(balance_id,order_no,order_store,responsible,phone,quantity)"
        + " VALUES(?,'XS88','泉州旗舰店','负责人','10000000001',2)", paid);
    jdbc.update("INSERT INTO supply_warehouses(id,name,code,address,created_by_account_id)"
        + " VALUES(98004,'西仓','inv-w','',1)");
    long start = revision(kind);
    String transfer = """
        {"revision":%d,"action":"调拨","lines":[
          {"balanceId":%d,"siteRef":"warehouse:98002","quantity":3,"note":"南发"},
          {"balanceId":%d,"siteRef":"warehouse:98004","quantity":2,"note":"南发"},
          {"balanceId":%d,"siteRef":"warehouse:98002","quantity":2,"note":"南发"},
          {"balanceId":%d,"siteRef":"warehouse:98001","quantity":1,"note":"北发"}]}
        """.formatted(start, paid, paid, unpaid, north);
    for (String bad : List.of(
        transfer.replace("98004\",\"quantity\":2", "98004\",\"quantity\":3"),
        transfer.replace("98004", "98002"),
        transfer.replace("98004", "98001"),
        transfer.replace("98004", "99999"),
        transfer.replace("quantity\":1", "quantity\":2"),
        transfer.replace("quantity\":1", "quantity\":1.5"))) {
      save(kind, bad).andExpect(status().isBadRequest());
    }
    assertThat(revision(kind)).isEqualTo(start);
    allocation(paid, 7, 2);
    allocation(north, 1, 0);
    save(kind, transfer).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(10))
        .andExpect(jsonPath("$.data.available").value(8));
    save(kind, transfer).andExpect(status().isBadRequest());
    allocation(paid, 3, 2);
    allocation(unpaid, 0, 0);
    allocation(north, 3, 0);
    long moved = jdbc.queryForObject("""
        SELECT id FROM supply_inventory_balances WHERE site_ref='warehouse:98002'
          AND product_kind=? AND sku_id=98001 AND provider_ref='supplier:98003'
        """, Long.class, kind);
    allocation(moved, 2, 0);
    synced(kind,10,10);
    mvc.perform(get(API + kind + "/98001/history").param("action","调拨"))
        .andExpect(jsonPath("$.data.total").value(4)).andExpect(jsonPath("$.data.records[0].note").value("北发"))
        .andExpect(jsonPath("$.data.records[1].provider").value("测试工厂"));
    String issue = """
        {"revision":%d,"action":"出库","lines":[
          {"balanceId":%d,"quantity":1,"note":"南门"},
          {"balanceId":%d,"quantity":2,"note":"北门"},
          {"balanceId":%d,"quantity":1,"note":"北门"}]}
        """.formatted(revision(kind), paid, moved, north);
    save(kind, issue.replace("quantity\":2","quantity\":3")).andExpect(status().isBadRequest());
    save(kind, issue.replace("balanceId\":" + north + ",", "balanceId\":" + moved + ","))
        .andExpect(status().isBadRequest());
    allocation(paid,3,2);
    save(kind,issue).andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(6))
        .andExpect(jsonPath("$.data.available").value(4));
    allocation(paid,2,2);
    allocation(moved,0,0);
    allocation(north,2,0);
    synced(kind,6,6);
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void pickerUsesActiveScopedSitesInsteadOfSupplierProfileOrUserInput(String kind) throws Exception {
    setup(kind);
    jdbc.update("""
        INSERT INTO supplier_warehouses(id,supplier_id,name,region_code,region,address,status,created_by_account_id)
        VALUES (98010,98003,'一库','350500','泉州','南路','enabled',1),
               (98011,98003,'二库','350500','泉州','北路','enabled',1),
               (98012,98003,'三库','350500','泉州','东路','disabled',1),
               (98013,98003,'四库','350500','泉州','西路','enabled',2)
        """);
    jdbc.update("INSERT INTO accounts(id,phone,display_name,status) VALUES(98020,'15926629885','测试单位','enabled')");
    jdbc.update("INSERT INTO tenants(id,account_id,status,business_types,created_by_account_id)"
        + " VALUES(98020,98020,'enabled','cityPartner,finishedSupplier,slabSupplier',1)");
    jdbc.update("INSERT INTO tenant_businesses(tenant_id,business_type) VALUES"
        + "(98020,'cityPartner'),(98020,'finishedSupplier'),(98020,'slabSupplier')");
    jdbc.update("""
        INSERT INTO stores(id,tenant_id,name,type,status,created_by_account_id) VALUES
        (98021,98020,'合伙人门店','cityPartner','enabled',1),(98022,98020,'内部供应商','finishedSupplier','enabled',1),
        (98023,98020,'大板','slabSupplier','enabled',1),(98024,98020,'停用','cityPartner','disabled',1)
        """);
    String url = API + kind + "/98001";
    for (String receipt : List.of("true","false")) {
      mvc.perform(get(url).param("receipt",receipt)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.directory.sites[*].ref").value(org.hamcrest.Matchers.hasItems(
              "store:98021","store:98022","supplier-warehouse:98010","supplier-warehouse:98011")))
          .andExpect(jsonPath("$.data.directory.sites[*].address").value(org.hamcrest.Matchers.hasItem("泉州北路")));
    }
    jdbc.update("UPDATE tenant_businesses SET status='disabled' WHERE tenant_id=98020 AND business_type='cityPartner'");
    String body = """
        {"revision":0,"action":"入库","lines":[{"siteRef":"%s","purchased":true,"quantity":2}]}
        """;
    for (String ref : List.of("other","manual:xx","supplier:98003","supplier-warehouse:98012",
        "supplier-warehouse:98013","store:98021","store:98023","store:98024")) {
      save(kind, body.formatted(ref)).andExpect(status().isBadRequest());
    }
    save(kind, body.formatted("warehouse:98001").replace("\"quantity\"", "\"address\":\"伪造\",\"quantity\""))
        .andExpect(status().isBadRequest());
    jdbc.update("UPDATE suppliers SET status='disabled' WHERE id=98003");
    save(kind, body.formatted("supplier-warehouse:98011")).andExpect(status().isBadRequest());
    jdbc.update("UPDATE suppliers SET status='enabled' WHERE id=98003");
    save(kind, body.formatted("supplier-warehouse:98011")).andExpect(status().isOk());
    assertThat(jdbc.queryForObject("SELECT site_address FROM supply_inventory_balances WHERE product_kind=?"
        + " AND sku_id=98001 AND site_ref='supplier-warehouse:98011'",String.class,kind)).isEqualTo("泉州北路");
  }

  private long position(String kind, String supplier) {
    return jdbc.queryForObject("""
        SELECT id FROM supply_inventory_balances
        WHERE product_kind=? AND sku_id=98001 AND site_ref='warehouse:98001' AND provider_ref=?
        """, Long.class, kind, supplier);
  }

  private org.springframework.test.web.servlet.ResultActions convert(String kind, long balance, int amount, String supplier)
      throws Exception {
    return save(kind, """
        {"action":"购买变更","revision":%d,"lines":[
          {"balanceId":%d,"quantity":%d,"providerKey":"%s","note":"整批预留"}]}
        """.formatted(revision(kind), balance, amount, supplier));
  }

  private void allocation(long id, int quantity, int held) {
    assertThat(jdbc.queryForObject("SELECT quantity FROM supply_inventory_balances WHERE id=?", Integer.class, id))
        .isEqualTo(quantity);
    assertThat(jdbc.queryForObject("""
        SELECT COALESCE(SUM(quantity),0) FROM supply_inventory_holds
        WHERE balance_id=? AND order_no='XS88' AND order_store='泉州旗舰店'
        """, Integer.class, id)).isEqualTo(held);
  }

  @ParameterizedTest @ValueSource(strings={"finished","accessory"})
  void purchaseChangePreservesPhysicalStockAndEveryReservation(String kind) throws Exception {
    setup(kind);
    String supplier = "supplier:98003";
    save(kind, """
        {"revision":0,"action":"入库","lines":[
          {"siteRef":"warehouse:98001","purchased":false,"providerKey":"supplier:98003","quantity":10}]}
        """).andExpect(status().isOk());
    long unpaid = position(kind, supplier);
    jdbc.update("INSERT INTO supply_inventory_holds(balance_id,order_no,order_store,responsible,phone,quantity)"
        + " VALUES(?,'XS88','泉州旗舰店','林晓','10000000001',2)", unpaid);
    String p = prefix(kind);
    as("supply-chain","self",p+"view",p+"detail",p+"inbound");
    convert(kind, unpaid, 10, "").andExpect(status().isForbidden());
    as("supply-chain","self",p+"view",p+"detail",p+"purchase-change",p+"history",p+"orders");
    convert(kind, unpaid, 11, "").andExpect(status().isBadRequest());
    convert(kind, unpaid, 0, "").andExpect(status().isBadRequest());
    for (String invalid : List.of("-1", "1.2", "1e1", "\"3\"", "null")) {
      save(kind, """
          {"action":"购买变更","revision":%d,"lines":[{"balanceId":%d,"quantity":%s}]}
          """.formatted(revision(kind), unpaid, invalid)).andExpect(status().isBadRequest());
    }
    convert(kind, unpaid, 10, supplier).andExpect(status().isBadRequest());
    allocation(unpaid, 10, 2);
    convert(kind, unpaid, 10, "").andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(10)).andExpect(jsonPath("$.data.available").value(8));
    long paid = position(kind, "");
    allocation(unpaid, 0, 0);
    allocation(paid, 10, 2);
    String url = API + kind + "/98001";
    mvc.perform(get(url + "/history").param("action","购买变更")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.records[0].purchasedBefore").value(false))
        .andExpect(jsonPath("$.data.records[0].purchaseQuantity").value(10))
        .andExpect(jsonPath("$.data.records[0].provider").value("测试工厂"))
        .andExpect(jsonPath("$.data.records[0].before").value(10))
        .andExpect(jsonPath("$.data.records[0].after").value(10));
    convert(kind, paid, 1, "").andExpect(status().isBadRequest());
    convert(kind, paid, 1, "supplier:99999").andExpect(status().isBadRequest());
    allocation(paid, 10, 2);
    convert(kind, paid, 8, supplier).andExpect(status().isOk());
    allocation(paid, 2, 2);
    allocation(unpaid, 8, 0);
    convert(kind, paid, 1, supplier).andExpect(status().isOk());
    allocation(paid, 1, 1);
    allocation(unpaid, 9, 1);
    convert(kind, paid, 1, supplier).andExpect(status().isOk());
    allocation(paid, 0, 0);
    allocation(unpaid, 10, 2);
    mvc.perform(get(url)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.holds.length()").value(1))
        .andExpect(jsonPath("$.data.holds[0].number").value("XS88"))
        .andExpect(jsonPath("$.data.holds[0].quantity").value(2));
    mvc.perform(get(url + "/history").param("action","购买变更")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.total").value(4))
        .andExpect(jsonPath("$.data.records[0].purchasedBefore").value(true))
        .andExpect(jsonPath("$.data.records[0].purchaseQuantity").value(1));
    synced(kind, 10, 10);
  }

  @org.junit.jupiter.api.Test
  @Transactional(propagation = org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
  void failedBatchRollsBackAndConcurrentReceiptsCannotDoubleCount() throws Exception {
    jdbc.update("""
        INSERT INTO finished_products(id,name,sku,source_status,status,created_by_account_id,total_stock)
        VALUES(98400,'并发验收','inventory-98400','warehouse','warehouse',1,0)
        """);
    jdbc.update("""
        INSERT INTO finished_product_variants(id,finished_product_id,variant_label,stock,spec_deleted)
        VALUES(98401,98400,'测试规格',0,FALSE)
        """);
    jdbc.update("""
        INSERT INTO supply_warehouses (id,name,code,address,created_by_account_id)
        VALUES (98401,'并发验收仓','INV-98401','西区',1)
        """);
    String url = API + "finished/98401";
    String p = prefix("finished");
    as("supply-chain","self",p+"view",p+"inbound");
    String body = """
        {"revision":0,"action":"入库","lines":[{"siteRef":"warehouse:98401","purchased":true,"quantity":10}]}
        """;
    for (String bad : List.of(
        body.replace("10}", "10},{\"siteRef\":\"warehouse:98401\",\"purchased\":false,\"quantity\":2}"),
        body.replace("\"quantity\":10", "\"note\":\"只有备注\""),
        body.replace("10}", "10},{\"siteRef\":\"warehouse:98401\",\"purchased\":true,\"quantity\":2}"),
        body.replace("10}", "0}"), body.replace("10}", "-1}"), body.replace("10}", "1.2}"),
        body.replace("10}", "1e1}"), body.replace("10}", "\"3\"}"), body.replace("10}", "null}"),
        body.replace("入库", "未知操作"))) {
      mvc.perform(post(url).contentType("application/json").content(bad)).andExpect(status().isBadRequest());
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM supply_inventory_balances WHERE sku_id=98401", Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM supply_inventory_changes WHERE sku_id=98401", Long.class)).isZero();
    var gate = new java.util.concurrent.CyclicBarrier(2);
    java.util.concurrent.Callable<Integer> submit = () -> {
      as("supply-chain","self",p+"view",p+"inbound");
      try {
        gate.await(10, java.util.concurrent.TimeUnit.SECONDS);
        return mvc.perform(post(url).contentType("application/json").content(body)).andReturn().getResponse().getStatus();
      } finally {
        clear();
      }
    };
    try (var pool = java.util.concurrent.Executors.newFixedThreadPool(2)) {
      var first = pool.submit(submit);
      var second = pool.submit(submit);
      assertThat(List.of(first.get(), second.get())).containsExactlyInAnyOrder(200,400);
    }
    assertThat(jdbc.queryForObject("SELECT quantity FROM supply_inventory_balances WHERE sku_id=98401", Integer.class)).isEqualTo(10);
    assertThat(jdbc.queryForObject("SELECT stock FROM finished_product_variants WHERE id=98401", Integer.class)).isEqualTo(10);
    assertThat(jdbc.queryForObject("SELECT total_stock FROM finished_products WHERE id=98400", Integer.class)).isEqualTo(10);
  }
}

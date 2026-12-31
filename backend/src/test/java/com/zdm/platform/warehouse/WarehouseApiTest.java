package com.zdm.platform.warehouse;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.SupplyChainTestSession;
import com.zdm.platform.auth.AuthAccountMapper;
import com.zdm.platform.security.SessionTokenService;
import com.zdm.platform.support.MySqlTestDatabase;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.mybatis.spring.SqlSessionTemplate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class WarehouseApiTest extends SpringContainerTestSupport {
  private static final String PATH = "/api/admin/warehouses";
  private static final String PREFIX = "supply-chain.warehouse-management.";
  private static final String VIEW = PREFIX + "view";
  private static final String WITHOUT_DELETE = String.join(",", VIEW, PREFIX + "create", PREFIX + "edit", PREFIX + "toggle-status");
  private static final String ALL = WITHOUT_DELETE + "," + PREFIX + "delete";
  private static final String PROFILE = """
      {"name":" 广州中心仓 ","code":" GZ-01 ","regionCode":"440113","region":"广东省广州市番禺区",
       "detailAddress":" 南村镇工业路1号 ","manager":"李经理",
       "contactPhone":"020-12345678","remark":"南门","createdByAccountId":99,
       "createdAt":"2001-01-01T00:00:00","status":"disabled","storeId":99,"tenantId":99}
      """;
  @Container
  private static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create()
      .withDatabaseName("zdm_warehouse_test").withUsername("test").withPassword("test");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
    registry.add("zdm.media.storage-path", () -> System.getProperty("java.io.tmpdir") + "/zdm-warehouse-test");
  }

  @Autowired private MockMvc mvc;
  @Autowired private SqlSessionTemplate sqlSession;
  @Autowired private JdbcTemplate jdbc;
  @Autowired private ObjectMapper json;
  @Autowired private AuthAccountMapper accounts;
  @Autowired private SessionTokenService sessions;
  private String token;

  @BeforeEach
  void login() {
    token = "Bearer " + SupplyChainTestSession.create(jdbc, accounts, sessions);
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", ALL);
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", ALL);
  }

  private static final String INTERNAL = "/api/admin/internal-supplier-warehouses";
  private static final String INTERNAL_PREFIX = PREFIX + "internal-supplier.";
  private static final String INTERNAL_ALL = ALL.replace(PREFIX, INTERNAL_PREFIX);
  private static final String INTERNAL_ADDRESS = """
      {"tenantId":99401,"storeId":99501,"regionCode":"440113","region":"广东省广州市番禺区",
       "detailAddress":"  北 区　A 1号  ","remark":"请 送南门","createdByAccountId":2,"status":"disabled"}
      """;

  private void allowInternalWarehouses() {
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", INTERNAL_ALL);
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", INTERNAL_ALL);
    for (int i = 1; i <= 5; i++) {
      jdbc.update("INSERT INTO accounts(id,phone,display_name) VALUES (?,?,?)",
          99400 + i, "1390010940" + i, "内部租户" + i);
      jdbc.update("INSERT INTO tenants(id,account_id,status,created_by_account_id) VALUES (?,?,?,?)",
          99400 + i, 99400 + i, i == 5 ? "disabled" : "enabled", i == 2 ? 2 : 1);
    }
    jdbc.update("""
        INSERT INTO tenant_businesses(tenant_id,business_type,status) VALUES
        (99401,'slabSupplier','enabled'),(99401,'finishedSupplier','enabled'),(99401,'factory','enabled'),
        (99401,'cityPartner','enabled'),(99402,'factory','enabled'),(99402,'finishedSupplier','disabled'),
        (99403,'cityPartner','enabled'),(99404,'slabSupplier','disabled'),(99405,'factory','enabled')
        """);
    jdbc.update("""
        INSERT INTO stores(id,tenant_id,name,type,status,created_by_account_id) VALUES
        (99501,99401,'成品店','finishedSupplier','enabled',1),(99502,99401,'大板店','slabSupplier','enabled',1),
        (99503,99401,'工厂店','factory','enabled',2),(99504,99401,'合伙人店','cityPartner','enabled',1),
        (99505,99401,'已停用','finishedSupplier','disabled',1),(99506,99402,'乙工厂','factory','enabled',1),
        (99507,99402,'业务停用','finishedSupplier','enabled',1),(99508,99403,'只开通合伙人','cityPartner','enabled',1),
        (99509,99404,'租户业务停用','slabSupplier','enabled',1),(99510,99405,'租户停用','factory','enabled',1)
        """);
    sqlSession.clearCache();
  }

  private JsonNode addInternal(String body) throws Exception {
    var result = mvc.perform(post(INTERNAL).header("Authorization", token).contentType("application/json").content(body))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("enabled"))
        .andExpect(jsonPath("$.data.createdByAccountId").value(1)).andExpect(jsonPath("$.data.supplierId").doesNotExist());
    return json.readTree(result.andReturn().getResponse().getContentAsByteArray()).get("data");
  }

  @Test void internalDirectoryAndWritesRequireTheStoresOwnBusinessAndTenant() throws Exception {
    mvc.perform(get(INTERNAL).header("Authorization", token)).andExpect(status().isForbidden());
    allowInternalWarehouses();
    mvc.perform(get(INTERNAL + "/tenant-options").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[?(@.id >= 99401)].id").value(org.hamcrest.Matchers.containsInAnyOrder(99401, 99402)))
        .andExpect(jsonPath("$.data[?(@.id == 99401)].stores[*].id")
            .value(org.hamcrest.Matchers.containsInAnyOrder(99501, 99502, 99503)))
        .andExpect(jsonPath("$.data[?(@.id == 99402)].stores[*].id").value(org.hamcrest.Matchers.contains(99506)))
        .andExpect(jsonPath("$.data[*].phone").doesNotExist());
    for (int id : new int[]{99501, 99502, 99503}) {
      assertThat(addInternal(INTERNAL_ADDRESS.replace("99501", String.valueOf(id))).path("storeId").asInt()).isEqualTo(id);
    }
    addInternal(INTERNAL_ADDRESS.replace("99401", "99402").replace("99501", "99506"));
    for (int[] invalid : new int[][] {{99401,99504}, {99401,99505}, {99401,99506}, {99402,99507},
        {99403,99508}, {99404,99509}, {99405,99510}}) {
      var body = INTERNAL_ADDRESS.replace("99401", String.valueOf(invalid[0])).replace("99501", String.valueOf(invalid[1]));
      for (var url : java.util.List.of(INTERNAL, INTERNAL + "/profile-check")) {
        mvc.perform(post(url).header("Authorization", token).contentType("application/json").content(body))
            .andExpect(status().isBadRequest());
      }
    }
    jdbc.update("UPDATE tenant_businesses SET status='disabled' WHERE tenant_id=99401 AND business_type='finishedSupplier'");
    mvc.perform(post(INTERNAL).header("Authorization", token).contentType("application/json").content(INTERNAL_ADDRESS))
        .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "storeId"));
    mvc.perform(post(INTERNAL).header("Authorization", token).contentType("application/json").content("{}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
            .value(org.hamcrest.Matchers.containsInAnyOrder("tenantId","storeId","regionCode","detailAddress")));
  }

  @Test void internalWarehouseLocksItsOwnerAndCleansOnlyTheAddress() throws Exception {
    allowInternalWarehouses();
    var first = addInternal(INTERNAL_ADDRESS);
    assertThat(first.path("tenantName").asText()).isEqualTo("内部租户1");
    assertThat(first.path("storeName").asText()).isEqualTo("成品店");
    assertThat(first.path("address").asText()).isEqualTo("广东省广州市番禺区北区A1号");
    assertThat(first.path("remark").asText()).isEqualTo("请 送南门");
    String id = first.path("id").asText();
    String item = INTERNAL + "/" + id;
    String check = INTERNAL + "/profile-check?id=" + id;
    String named = INTERNAL_ADDRESS.replace("{", "{\"name\":\"库一\",\"code\":\"W1\",");
    for (var op : java.util.List.of(post(INTERNAL), post(check), put(item))) {
      mvc.perform(op.header("Authorization", token).contentType("application/json")
          .content(named.replace("北 区　A 1号", "　 ")))
          .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "detailAddress"));
    }
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(named.replace("北 区　A 1号", "东　区 B 2 号")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.detailAddress").value("东区B2号"));
    var second = addInternal(INTERNAL_ADDRESS);
    for (var op : java.util.List.of(post(INTERNAL), post(INTERNAL + "/profile-check"),
        put(INTERNAL + "/" + second.path("id").asLong()))) {
      mvc.perform(op.header("Authorization", token).contentType("application/json").content(named))
          .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
              .value(org.hamcrest.Matchers.containsInAnyOrder("name", "code")));
    }
    addInternal(named.replace("99501", "99502"));
    for (String moved : java.util.List.of(INTERNAL_ADDRESS.replace("99501", "99502"),
        INTERNAL_ADDRESS.replace("99401", "99402").replace("99501", "99506"),
        INTERNAL_ADDRESS.replace("99501", "null"), INTERNAL_ADDRESS.replace("99401", "null"))) {
      for (var op : java.util.List.of(post(check), put(item))) {
        mvc.perform(op.header("Authorization", token).contentType("application/json").content(moved))
            .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field",
                moved.contains("99401") ? "storeId" : "tenantId"));
      }
    }
    mvc.perform(get(item + "/status-check").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.detailAddress").value("东区B2号"));
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"disabled\",\"storeId\":99502}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.storeId").value(99501));
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("disabled")).andExpect(jsonPath("$.data.tenantId").value(99401));
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isBadRequest());
  }

  @Test void internalWarehouseRequiresItsOwnGrantsAndAllThreeDataScopes() throws Exception {
    allowInternalWarehouses();
    String own = INTERNAL + "/" + addInternal(INTERNAL_ADDRESS).path("id").asLong();
    String otherStore = INTERNAL_ADDRESS.replace("99501", "99503");
    String otherTenant = INTERNAL_ADDRESS.replace("99401", "99402").replace("99501", "99506");
    long foreignStoreId = addInternal(otherStore).path("id").asLong();
    long foreignTenantId = addInternal(otherTenant).path("id").asLong();
    long otherCreatorId = addInternal(INTERNAL_ADDRESS).path("id").asLong();
    jdbc.update("UPDATE internal_supplier_warehouses SET created_by_account_id=2 WHERE id=?", otherCreatorId);
    jdbc.update("UPDATE employees SET data_permission='self' WHERE id=990000");
    sqlSession.clearCache();
    mvc.perform(get(INTERNAL + "/tenant-options").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[?(@.id >= 99401)].id").value(org.hamcrest.Matchers.contains(99401)))
        .andExpect(jsonPath("$.data[?(@.id == 99401)].stores[*].id")
            .value(org.hamcrest.Matchers.containsInAnyOrder(99501,99502)));
    mvc.perform(get(INTERNAL).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].storeId").value(org.hamcrest.Matchers.contains(99501)));
    for (String body : java.util.List.of(otherStore, otherTenant)) {
      mvc.perform(post(INTERNAL).header("Authorization", token).contentType("application/json").content(body))
          .andExpect(status().isBadRequest());
    }
    for (long id : new long[] {foreignStoreId, foreignTenantId, otherCreatorId}) {
      String item = INTERNAL + "/" + id;
      mvc.perform(put(item).header("Authorization", token).contentType("application/json").content(INTERNAL_ADDRESS))
          .andExpect(status().isForbidden());
      mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
          .content("{\"status\":\"disabled\"}")).andExpect(status().isForbidden());
      mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isForbidden());
    }
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", INTERNAL_PREFIX + "view," + INTERNAL_PREFIX + "edit");
    sqlSession.clearCache();
    mvc.perform(get(INTERNAL + "/tenant-options").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(put(own).header("Authorization", token).contentType("application/json").content(INTERNAL_ADDRESS))
        .andExpect(status().isOk());
    mvc.perform(delete(own).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isForbidden());
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", ALL);
    sqlSession.clearCache();
    mvc.perform(get(INTERNAL).header("Authorization", token)).andExpect(status().isForbidden());
  }

  private JsonNode create() throws Exception {
    var response = mvc.perform(post(PATH).header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.name").value("广州中心仓"))
        .andExpect(jsonPath("$.data.code").value("GZ-01"))
        .andExpect(jsonPath("$.data.regionCode").value("440113"))
        .andExpect(jsonPath("$.data.region").value("广东省广州市番禺区"))
        .andExpect(jsonPath("$.data.detailAddress").value("南村镇工业路1号"))
        .andExpect(jsonPath("$.data.address").value("广东省广州市番禺区南村镇工业路1号"))
        .andExpect(jsonPath("$.data.status").value("enabled"))
        .andExpect(jsonPath("$.data.createdByAccountId").value(1))
        .andExpect(jsonPath("$.data.createdByName").value(jdbc.queryForObject(
            "SELECT display_name FROM accounts WHERE id=1", String.class)))
        .andReturn().getResponse();
    var data = json.readTree(response.getContentAsByteArray()).get("data");
    assertThat(data.path("createdAt").asText()).isNotBlank().doesNotStartWith("2001");
    return data;
  }

  @Test
  void profileAndStatusCannotOverwriteEachOtherOrCreationMetadata() throws Exception {
    JsonNode first = create();
    String item = PATH + "/" + first.get("id").asLong();
    mvc.perform(get(item + "/status-check").header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("enabled"));
    mvc.perform(post(PATH).header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "code"))
        .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.containsInAnyOrder("name", "code")))
        .andExpect(jsonPath("$.fieldErrors[*].message").value(org.hamcrest.Matchers.containsInAnyOrder(
            "仓库名称已存在", "仓库编号已存在")));
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"disabled\",\"address\":\"忽略\"}")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.address").value("广东省广州市番禺区南村镇工业路1号"));
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("南门", "").replace("disabled", "enabled").replace("李经理", "张经理")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.manager").value("张经理"))
        .andExpect(jsonPath("$.data.remark").value(""))
        .andExpect(jsonPath("$.data.status").value("disabled"))
        .andExpect(jsonPath("$.data.createdAt").value(first.get("createdAt").asText()))
        .andExpect(jsonPath("$.data.createdByAccountId").value(1));
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"enabled\"}")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("enabled"))
        .andExpect(jsonPath("$.data.manager").value("张经理"));
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("南村镇工业路1号", " "))).andExpect(status().isBadRequest());
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"unknown\"}")).andExpect(status().isBadRequest());
  }

  @Test
  void regionStreetAndContactsAreRequiredOnCreateAndEditAndRemarksCanUse200Characters() throws Exception {
    var form = json.readValue(PROFILE, com.fasterxml.jackson.databind.node.ObjectNode.class);
    form.put("regionCode", "4401").put("detailAddress", " ").put("manager", "  ").put("contactPhone", "");
    form.put("remark", "字".repeat(201));
    String tooLong = json.writeValueAsString(form);
    JsonNode created = create();
    String item = PATH + "/" + created.get("id").asLong();
    for (var request : java.util.List.of(post(PATH), post(PATH + "/profile-check"))) {
      mvc.perform(request.header("Authorization", token).contentType("application/json").content(tooLong))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.containsInAnyOrder(
              "name", "code", "regionCode", "detailAddress", "manager", "contactPhone", "remark")));
    }
    for (var request : java.util.List.of(put(item), post(PATH + "/profile-check").param("id", created.get("id").asText()))) {
      mvc.perform(request.header("Authorization", token).contentType("application/json").content(tooLong))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.containsInAnyOrder(
              "regionCode", "detailAddress", "manager", "contactPhone", "remark")));
    }
    String full = "仓".repeat(200);
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("南门", full).replace("440113", "440605")
            .replace("广东省广州市番禺区", "广东省佛山市南海区").replace("南村镇工业路1号", "桂城街道2号")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.address").value("广东省佛山市南海区桂城街道2号"));
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].remark").value(full))
        .andExpect(jsonPath("$.data[0].regionCode").value("440605"))
        .andExpect(jsonPath("$.data[0].detailAddress").value("桂城街道2号"));
  }

  @Test
  void profileChecksNeverWriteAndEditsCombineBothConflictsWithMissingFields() throws Exception {
    String check = PATH + "/profile-check";
    mvc.perform(post(check).header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(true));
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM supply_warehouses", Integer.class)).isZero();
    String id = create().get("id").asText();
    mvc.perform(post(check).param("id", id).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("南门", "不应写入"))).andExpect(status().isOk());
    jdbc.update("""
        INSERT INTO supply_warehouses (name,code,address,created_by_account_id)
        VALUES ('佛山仓','FS','地址',1),('深圳仓','SZ','地址',1)
        """);
    String mixed = """
        {"code":" SZ ","name":" 佛山仓 ","regionCode":"","region":"","manager":" ","contactPhone":""}
        """;
    for (var request : java.util.List.of(put(PATH + "/" + id), post(check).param("id", id))) {
      mvc.perform(request.header("Authorization", token).contentType("application/json").content(mixed))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.containsInAnyOrder(
              "name", "code", "regionCode", "detailAddress", "manager", "contactPhone")))
          .andExpect(jsonPath("$.fieldErrors[*].message").value(org.hamcrest.Matchers.containsInAnyOrder(
              "仓库名称已存在", "仓库编号已存在", "请选择省市区", "请输入详细地址", "请输入仓库负责人", "请输入联系电话")));
    }
    mvc.perform(put(PATH + "/" + id).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("广州中心仓", "佛山仓").replace("GZ-01", "SZ")))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.containsInAnyOrder("name", "code")));
    mvc.perform(post(check).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace(" GZ-01 ", " ")))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].message")
            .value(org.hamcrest.Matchers.containsInAnyOrder("请输入仓库编号", "仓库名称已存在")));
    assertThat(jdbc.queryForObject("SELECT remark FROM supply_warehouses WHERE id=?", String.class, id))
        .isEqualTo("南门");
  }

  @Test
  void oldAddressIsReadableWithoutGuessingTheRegionAndCanBeCompletedOnEdit() throws Exception {
    jdbc.update("""
        INSERT INTO supply_warehouses (name,code,address,created_by_account_id)
        VALUES ('旧仓','OLD','原地址南门3号',1)
        """);
    long id = jdbc.queryForObject("SELECT id FROM supply_warehouses WHERE code='OLD'", Long.class);
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].address").value("原地址南门3号"))
        .andExpect(jsonPath("$.data[0].detailAddress").value("原地址南门3号"))
        .andExpect(jsonPath("$.data[0].regionCode").doesNotExist());
    mvc.perform(put(PATH + "/" + id).header("Authorization", token).contentType("application/json")
        .content(PROFILE.replace("GZ-01", "OLD").replace("南村镇工业路1号", "原地址南门3号")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.address").value("广东省广州市番禺区原地址南门3号"));
  }

  @Test
  void checksNamesOnCreateAndRenameIncludingDisabledRowsAndExcludesTheCurrentId() throws Exception {
    long first = create().get("id").asLong();
    jdbc.update("UPDATE supply_warehouses SET status='disabled' WHERE id=?", first);
    String other = PROFILE.replace("GZ-01", "GZ-02");
    mvc.perform(post(PATH).header("Authorization", token).contentType("application/json").content(other))
        .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "name"))
        .andExpect(jsonPath("$.message").value("仓库名称已存在"));
    String unique = other.replace("广州中心仓", "佛山中心仓");
    var response = mvc.perform(post(PATH).header("Authorization", token).contentType("application/json").content(unique))
        .andExpect(status().isOk()).andReturn().getResponse();
    String second = PATH + "/" + json.readTree(response.getContentAsByteArray()).at("/data/id").asLong();
    mvc.perform(put(second).header("Authorization", token).contentType("application/json").content(other))
        .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "name"));
    mvc.perform(put(second).header("Authorization", token).contentType("application/json").content(unique))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.name").value("佛山中心仓"));
  }

  @Test
  @Transactional(propagation = Propagation.NOT_SUPPORTED)
  void concurrentCreatesWithTheSameNameOnlyPersistOnce() throws Exception {
    var ready = new CountDownLatch(2);
    try (var workers = Executors.newFixedThreadPool(2)) {
      var calls = java.util.List.of("RACE-1", "RACE-2").stream().map(code -> workers.submit(() -> {
        ready.countDown();
        assertThat(ready.await(10, TimeUnit.SECONDS)).isTrue();
        return mvc.perform(post(PATH).header("Authorization", token).contentType("application/json")
            .content(PROFILE.replace("广州中心仓", "并发仓").replace("GZ-01", code))).andReturn().getResponse();
      })).toList();
      var first = calls.get(0).get(15, TimeUnit.SECONDS);
      var second = calls.get(1).get(15, TimeUnit.SECONDS);
      assertThat(java.util.List.of(first.getStatus(), second.getStatus())).containsExactlyInAnyOrder(200, 400);
      assertThat((first.getStatus() == 400 ? first : second).getHeader("X-Zdm-Invalid-Field")).isEqualTo("name");
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM supply_warehouses WHERE name='并发仓'", Integer.class)).isOne();
    } finally {
      jdbc.update("DELETE FROM supply_warehouses WHERE code IN ('RACE-1','RACE-2')");
    }
  }

  @Test
  void deletionRechecksPermissionAndOnlyRemovesTheChosenIdEvenForIdenticalLegacyNames() throws Exception {
    long id = create().get("id").asLong();
    jdbc.update("""
        INSERT INTO supply_warehouses (name,code,address,created_by_account_id)
        VALUES ('广州中心仓','OLD-01','原地址',1)
        """);
    String item = PATH + "/" + id;
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.code").value("GZ-01"));
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", WITHOUT_DELETE);
    sqlSession.clearCache();
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isForbidden());
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", ALL);
    sqlSession.clearCache();
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data").value(true));
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isBadRequest());
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isBadRequest());
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].code").value(org.hamcrest.Matchers.contains("OLD-01")));
  }

  @Test
  void sortsByCreationTimeThenIdAndScopesBothReadsAndWrites() throws Exception {
    create();
    jdbc.update("""
        INSERT INTO supply_warehouses (name,code,address,created_by_account_id,created_at) VALUES
        ('仓B','B','佛山',2,'2021-01-01'),('仓C','C','广州',1,'2021-01-01'),('仓D','D','广州',1,'2020-01-01')
        """);
    long other = jdbc.queryForObject("SELECT id FROM supply_warehouses WHERE code='B'", Long.class);
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].code").value(org.hamcrest.Matchers.contains("GZ-01", "C", "B", "D")));
    // JDBC fixture changes share the test transaction with MyBatis. Start each changed
    // permission scenario with a fresh session cache, as in separate HTTP requests.
    jdbc.update("UPDATE employees SET data_permission='self' WHERE id=990000");
    sqlSession.clearCache();
    assertThat(sessions.authenticate(token.substring(7)).dataPermission()).isEqualTo("self");
    mvc.perform(get(PATH).param("createdByAccountId", "2").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].code").value(org.hamcrest.Matchers.contains("GZ-01", "C", "D")));
    mvc.perform(get(PATH + "/" + other + "/status-check").header("Authorization", token))
        .andExpect(status().isForbidden());
    mvc.perform(get(PATH + "/" + other + "/delete-check").header("Authorization", token))
        .andExpect(status().isForbidden());
    mvc.perform(delete(PATH + "/" + other).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(put(PATH + "/" + other).header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isForbidden());
    mvc.perform(post(PATH + "/profile-check").param("id", Long.toString(other)).header("Authorization", token)
        .contentType("application/json").content("{}")).andExpect(status().isForbidden());
    mvc.perform(patch(PATH + "/" + other + "/status").header("Authorization", token)
        .contentType("application/json").content("{\"status\":\"disabled\"}")).andExpect(status().isForbidden());
    assertThat(jdbc.queryForObject("SELECT status FROM supply_warehouses WHERE id=?", String.class, other))
        .isEqualTo("enabled");
  }

  @Test
  void requiresSupplyChainTerminalAndRoleGrants() throws Exception {
    var admin = accounts.findLatestEnabledByAccountId(1L);
    assertThat(admin.getClientCode()).isEqualTo("admin");
    assertThat(admin.getIdentityType()).isEqualTo("platform_admin");
    String adminToken = "Bearer " + sessions.issue(admin);
    mvc.perform(get(PATH).header("Authorization", adminToken)).andExpect(status().isForbidden());
    mvc.perform(delete(PATH + "/1").header("Authorization", adminToken)).andExpect(status().isForbidden());
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", VIEW);
    sqlSession.clearCache();
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(get(PATH + "/1/status-check").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(PATH + "/1/delete-check").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(delete(PATH + "/1").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(post(PATH).header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isForbidden());
    mvc.perform(post(PATH + "/profile-check").header("Authorization", token)
        .contentType("application/json").content("{}")).andExpect(status().isForbidden());
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", ALL);
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", VIEW);
    sqlSession.clearCache();
    mvc.perform(post(PATH + "/profile-check").param("id", "1").header("Authorization", token)
        .contentType("application/json").content(PROFILE)).andExpect(status().isForbidden());
    mvc.perform(get(PATH + "/1/delete-check").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(delete(PATH + "/1").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(put(PATH + "/1").header("Authorization", token).contentType("application/json").content(PROFILE))
        .andExpect(status().isForbidden());
    mvc.perform(patch(PATH + "/1/status").header("Authorization", token)
        .contentType("application/json").content("{\"status\":\"disabled\"}")).andExpect(status().isForbidden());
    jdbc.update("UPDATE roles SET function_permissions='' WHERE id=990000");
    sqlSession.clearCache();
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isForbidden());
  }

  private static final String PARTNER = "/api/admin/partner-store-warehouses";
  private static final String PARTNER_ALL = ALL.replace(PREFIX, PREFIX + "partner-store.");
  private static final String PARTNER_ADDRESS = """
      {"tenantId":99201,"storeId":99301,"regionCode":"440113","region":"广东省广州市番禺区",
       "detailAddress":"  南　 村 镇 1号　","status":"disabled","createdByAccountId":99}
      """;

  private void allowPartnerWarehouses() {
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", PARTNER_ALL);
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", PARTNER_ALL);
    for (int i = 1; i <= 5; i++) {
      jdbc.update("INSERT INTO accounts(id,phone,display_name) VALUES (?,?,?)",
          99200 + i, "1390010920" + i, "合伙测试租户" + i);
      jdbc.update("INSERT INTO tenants(id,account_id,status,business_types,created_by_account_id) VALUES (?,?,?,?,?)",
          99200 + i, 99200 + i, i == 4 ? "disabled" : "enabled", "cityPartner", i == 2 ? 2 : 1);
    }
    jdbc.update("""
        INSERT INTO tenant_businesses(tenant_id,business_type,status) VALUES
        (99201,'cityPartner','enabled'),(99202,'cityPartner','enabled'),(99203,'cityPartner','disabled'),
        (99204,'cityPartner','enabled'),(99205,'finishedSupplier','enabled')
        """);
    jdbc.update("""
        INSERT INTO stores(id,tenant_id,name,type,status,created_by_account_id) VALUES
        (99301,99201,'合伙门店甲','cityPartner','enabled',1),
        (99302,99201,'合伙门店乙','cityPartner','enabled',1),
        (99303,99201,'停用店','cityPartner','disabled',1),
        (99304,99201,'其他类型店','finishedSupplier','enabled',1),
        (99305,99202,'另一租户门店','cityPartner','enabled',1),
        (99306,99203,'未开通门店','cityPartner','enabled',1),
        (99307,99204,'停用租户门店','cityPartner','enabled',1),
        (99308,99205,'未开通业务门店','cityPartner','enabled',1),
        (99309,99201,'他人创建门店','cityPartner','enabled',2)
        """);
    sqlSession.clearCache();
  }

  private JsonNode addPartnerWarehouse(String body) throws Exception {
    var response = mvc.perform(post(PARTNER).header("Authorization", token).contentType("application/json")
        .content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("enabled"))
        .andExpect(jsonPath("$.data.createdByAccountId").value(1)).andReturn().getResponse();
    return json.readTree(response.getContentAsByteArray()).get("data");
  }

  @Test
  void partnerWarehouseProfilesUseTheStoreForOwnershipAndUniqueness() throws Exception {
    allowPartnerWarehouses();
    var first = addPartnerWarehouse(PARTNER_ADDRESS);
    assertThat(first.path("tenantName").asText()).isEqualTo("合伙测试租户1");
    assertThat(first.path("storeName").asText()).isEqualTo("合伙门店甲");
    assertThat(first.path("address").asText()).isEqualTo("广东省广州市番禺区南村镇1号");
    assertThat(first.has("supplierId")).isFalse();
    var second = addPartnerWarehouse(PARTNER_ADDRESS);
    String item = PARTNER + "/" + first.get("id").asLong();
    String named = PARTNER_ADDRESS.replace("{", "{\"code\":\"GD\",\"name\":\"华南仓\",");
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(named.replace("南　 村 镇 1号", " 东　 区  9号 ")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.detailAddress").value("东区9号"));
    assertThat(jdbc.queryForObject("SELECT address FROM partner_store_warehouses WHERE id=?", String.class,
        first.path("id").asLong())).isEqualTo("东区9号");
    for (var op : java.util.List.of(post(PARTNER), post(PARTNER + "/profile-check"),
        put(PARTNER + "/" + second.path("id").asLong()))) {
      mvc.perform(op.header("Authorization", token).contentType("application/json").content(named))
          .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
              .value(org.hamcrest.Matchers.containsInAnyOrder("code", "name")));
    }
    addPartnerWarehouse(named.replace("99301", "99302"));
    mvc.perform(get(item + "/status-check").header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.storeId").value(99301));
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"disabled\",\"storeId\":99302}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.storeId").value(99301));
    String check = PARTNER + "/profile-check?id=" + first.path("id").asLong();
    var changes = java.util.Map.of(
        "tenantId", named.replace("99201", "99202").replace("99301", "99305"),
        "storeId", named.replace("99301", "99302"));
    for (var change : changes.entrySet()) {
      for (var op : java.util.List.of(put(item), post(check))) {
        mvc.perform(op.header("Authorization", token).contentType("application/json").content(change.getValue()))
            .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", change.getKey()));
      }
    }
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("disabled"))
        .andExpect(jsonPath("$.data.tenantName").value("合伙测试租户1"))
        .andExpect(jsonPath("$.data.storeName").value("合伙门店甲"))
        .andExpect(jsonPath("$.data.detailAddress").value("东区9号"));
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isBadRequest());
    mvc.perform(get(PARTNER).header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.length()").value(2));
  }

  @Test
  void partnerChoicesAndWritesRequireAnEnabledBusinessAndItsOwnEnabledCityPartnerStore() throws Exception {
    mvc.perform(get(PARTNER).header("Authorization", token)).andExpect(status().isForbidden());
    allowPartnerWarehouses();
    mvc.perform(get(PARTNER + "/tenant-options").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[?(@.id >= 99201)].id").value(org.hamcrest.Matchers.containsInAnyOrder(99201, 99202)))
        .andExpect(jsonPath("$.data[?(@.id == 99201)].stores[*].id")
            .value(org.hamcrest.Matchers.containsInAnyOrder(99301, 99302, 99309)))
        .andExpect(jsonPath("$.data[?(@.id == 99202)].stores[*].id").value(org.hamcrest.Matchers.contains(99305)))
        .andExpect(jsonPath("$.data[*].phone").doesNotExist());
    String item = PARTNER + "/" + addPartnerWarehouse(PARTNER_ADDRESS).path("id").asLong();
    for (String body : java.util.List.of(PARTNER_ADDRESS.replace("99301", "99303"),
        PARTNER_ADDRESS.replace("99301", "99304"), PARTNER_ADDRESS.replace("99301", "99305"),
        PARTNER_ADDRESS.replace("99201", "99203").replace("99301", "99306"),
        PARTNER_ADDRESS.replace("99201", "99204").replace("99301", "99307"),
        PARTNER_ADDRESS.replace("99201", "99205").replace("99301", "99308"),
        PARTNER_ADDRESS.replace("南　 村 镇 1号", "  　 "))) {
      for (var op : java.util.List.of(post(PARTNER), put(item), post(PARTNER + "/profile-check"))) {
        mvc.perform(op.header("Authorization", token).contentType("application/json").content(body))
            .andExpect(status().isBadRequest());
      }
    }
    mvc.perform(post(PARTNER).header("Authorization", token).contentType("application/json").content("{}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
            .value(org.hamcrest.Matchers.containsInAnyOrder("tenantId", "storeId", "regionCode", "detailAddress")));
    jdbc.update("UPDATE tenant_businesses SET status='disabled' WHERE tenant_id=99201");
    mvc.perform(put(item).header("Authorization", token).contentType("application/json").content(PARTNER_ADDRESS))
        .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "tenantId"));
    mvc.perform(get(PARTNER).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].storeId").value(org.hamcrest.Matchers.contains(99301)));
  }

  @Test
  void partnerWarehousesCheckTenantStoreAndCreatorScopeAndIndependentActionGrants() throws Exception {
    allowPartnerWarehouses();
    String item = PARTNER + "/" + addPartnerWarehouse(PARTNER_ADDRESS).path("id").asLong();
    String otherStore = PARTNER_ADDRESS.replace("99301", "99309");
    String foreignTenant = PARTNER_ADDRESS.replace("99201", "99202").replace("99301", "99305");
    long foreignStoreId = addPartnerWarehouse(otherStore).path("id").asLong();
    long foreignTenantId = addPartnerWarehouse(foreignTenant).path("id").asLong();
    long otherCreatorId = addPartnerWarehouse(PARTNER_ADDRESS).path("id").asLong();
    jdbc.update("UPDATE partner_store_warehouses SET created_by_account_id=2 WHERE id=?", otherCreatorId);
    jdbc.update("UPDATE employees SET data_permission='self' WHERE id=990000");
    sqlSession.clearCache();
    mvc.perform(get(PARTNER + "/tenant-options").header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[?(@.id >= 99201)].id").value(org.hamcrest.Matchers.contains(99201)))
        .andExpect(jsonPath("$.data[?(@.id == 99201)].stores[*].id")
            .value(org.hamcrest.Matchers.containsInAnyOrder(99301, 99302)));
    mvc.perform(get(PARTNER).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].storeId").value(org.hamcrest.Matchers.contains(99301)));
    for (String body : java.util.List.of(otherStore, foreignTenant)) {
      mvc.perform(post(PARTNER).header("Authorization", token).contentType("application/json").content(body))
          .andExpect(status().isBadRequest());
    }
    for (long id : new long[] {foreignStoreId, foreignTenantId, otherCreatorId}) {
      String foreign = PARTNER + "/" + id;
      mvc.perform(put(foreign).header("Authorization", token).contentType("application/json").content(PARTNER_ADDRESS))
          .andExpect(status().isForbidden());
      mvc.perform(patch(foreign + "/status").header("Authorization", token).contentType("application/json")
          .content("{\"status\":\"disabled\"}")).andExpect(status().isForbidden());
      mvc.perform(delete(foreign).header("Authorization", token)).andExpect(status().isForbidden());
    }
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000",
        PREFIX + "partner-store.view," + PREFIX + "partner-store.edit");
    sqlSession.clearCache();
    mvc.perform(get(PARTNER + "/tenant-options").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(PARTNER_ADDRESS.replace("南　 村 镇 1号", "北 区 2号")))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.storeId").value(99301))
        .andExpect(jsonPath("$.data.detailAddress").value("北区2号"));
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", PREFIX + "partner-store.view");
    sqlSession.clearCache();
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(PARTNER).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(get(PARTNER + "/tenant-options").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isForbidden());
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", ALL);
    sqlSession.clearCache();
    mvc.perform(get(PARTNER).header("Authorization", token)).andExpect(status().isForbidden());
  }

  private static final String SUPPLIER = "/api/admin/supplier-warehouses";
  private static final String SUPPLIER_ALL = ALL.replace(PREFIX, PREFIX + "supplier.");
  private static final String ADDRESS = """
      {"supplierId":99101,"regionCode":"440113","region":"广东省广州市番禺区","detailAddress":"一号园",
       "status":"disabled","createdByAccountId":99,"storeId":1,"tenantId":1}
      """;

  private void allowSupplierWarehouses() {
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'",
        ALL + "," + SUPPLIER_ALL);
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", ALL + "," + SUPPLIER_ALL);
    jdbc.update("""
        INSERT INTO suppliers(id,name,owner_scope,owner_id,status,created_by_account_id) VALUES
        (99101,'甲供应商','platform',0,'enabled',1),(99102,'乙供应商','platform',0,'enabled',2),
        (99103,'停用供应商','platform',0,'disabled',1),(99104,'已删除供应商','platform',0,'enabled',1)
        """);
    jdbc.update("UPDATE suppliers SET deleted_at=NOW(6) WHERE id=99104");
    jdbc.update("""
        INSERT INTO suppliers(id,name,owner_scope,owner_id,tenant_id,store_id,status,created_by_account_id)
        VALUES (99105,'门店供应商','store',1,1,1,'enabled',1)
        """);
    sqlSession.clearCache();
  }

  private JsonNode addSupplierWarehouse(String body) throws Exception {
    var response = mvc.perform(post(SUPPLIER).header("Authorization", token).contentType("application/json")
        .content(body)).andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("enabled"))
        .andExpect(jsonPath("$.data.createdByAccountId").value(1)).andReturn().getResponse();
    return json.readTree(response.getContentAsByteArray()).get("data");
  }

  @Test
  void bothWarehouseTypesRemoveWhitespaceFromDetailOnlyOnCreateAndEdit() throws Exception {
    allowSupplierWarehouses();
    for (String path : java.util.List.of(PATH, SUPPLIER)) {
      var body = json.readValue(path.equals(PATH) ? PROFILE : ADDRESS, ObjectNode.class);
      body.put("remark", "南门 收货").put("detailAddress", " 西 区\u3000A  1\u00a0号 ");
      var result = mvc.perform(post(path).header("Authorization", token).contentType("application/json")
          .content(body.toString())).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.detailAddress").value("西区A1号"))
          .andExpect(jsonPath("$.data.address").value("广东省广州市番禺区西区A1号"))
          .andExpect(jsonPath("$.data.remark").value("南门 收货")).andReturn().getResponse();
      String item = path + "/" + json.readTree(result.getContentAsByteArray()).at("/data/id").asLong();
      body.put("detailAddress", " \u00a0\u3000\t ");
      for (var operation : java.util.List.of(post(path), put(item))) {
        mvc.perform(operation.header("Authorization", token).contentType("application/json").content(body.toString()))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors[*].field").value(org.hamcrest.Matchers.hasItem("detailAddress")));
      }
      body.put("detailAddress", "\t东 区\nB 2 号\u3000");
      mvc.perform(put(item).header("Authorization", token).contentType("application/json").content(body.toString()))
          .andExpect(status().isOk()).andExpect(jsonPath("$.data.detailAddress").value("东区B2号"));
      mvc.perform(get(path).header("Authorization", token)).andExpect(status().isOk())
          .andExpect(jsonPath("$.data.length()").value(1))
          .andExpect(jsonPath("$.data[0].address").value("广东省广州市番禺区东区B2号"));
    }
  }

  @Test
  void supplierAddressesCanRepeatBlankFieldsAndNeverEnterThePlatformDirectory() throws Exception {
    var platform = create();
    allowSupplierWarehouses();
    var first = addSupplierWarehouse(ADDRESS);
    var second = addSupplierWarehouse(ADDRESS.replace("一号园", "二号园"));
    assertThat(first.path("supplierName").asText()).isEqualTo("甲供应商");
    assertThat(first.path("address").asText()).isEqualTo("广东省广州市番禺区一号园");
    assertThat(first.path("id")).isNotEqualTo(second.path("id"));
    String item = SUPPLIER + "/" + first.get("id").asLong();
    mvc.perform(get(item + "/status-check").header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.supplierId").value(99101));
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"disabled\",\"supplierId\":99102}"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.supplierId").value(99101));
    String named = PROFILE.replace("{", "{\"supplierId\":99101,");
    mvc.perform(put(item).header("Authorization", token).contentType("application/json").content(named))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("disabled"))
        .andExpect(jsonPath("$.data.code").value("GZ-01"));
    for (var op : java.util.List.of(post(SUPPLIER), post(SUPPLIER + "/profile-check"))) {
      mvc.perform(op.header("Authorization", token).contentType("application/json").content(named))
          .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
              .value(org.hamcrest.Matchers.containsInAnyOrder("name", "code")));
    }
    addSupplierWarehouse(named.replace("99101", "99102"));
    var cleared = mvc.perform(put(item).header("Authorization", token).contentType("application/json")
        .content(ADDRESS)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.supplierName").value("甲供应商"));
    for (String field : java.util.List.of("code", "name", "contactPhone", "manager")) {
      cleared.andExpect(jsonPath("$.data." + field).value(""));
    }
    mvc.perform(patch(item + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"enabled\"}")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.status").value("enabled"));
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isBadRequest());
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.length()").value(2));
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.length()").value(1))
        .andExpect(jsonPath("$.data[0].id").value(platform.get("id").asLong()));
  }

  @Test
  void supplierWarehouseEditCannotChangeOrClearTheOwnerEvenWithAccessToBothSuppliers() throws Exception {
    allowSupplierWarehouses();
    long id = addSupplierWarehouse(ADDRESS).get("id").asLong();
    String check = SUPPLIER + "/profile-check?id=" + id;
    String update = SUPPLIER + "/" + id;
    String edited = ADDRESS.replace("一号园", "三号园");
    mvc.perform(post(check).header("Authorization", token).contentType("application/json").content(edited))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data").value(true));
    for (String invalid : java.util.List.of(edited.replace("99101", "99102"), edited.replace("99101", "null"),
        edited.replace("\"supplierId\":99101,", ""))) {
      for (var op : java.util.List.of(post(check), put(update))) {
        mvc.perform(op.header("Authorization", token).contentType("application/json").content(invalid))
            .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "supplierId"))
            .andExpect(jsonPath("$.message").value("编辑时不能修改所属供应商"));
      }
    }
    mvc.perform(get(update + "/status-check").header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.supplierId").value(99101))
        .andExpect(jsonPath("$.data.detailAddress").value("一号园"));
    mvc.perform(put(update).header("Authorization", token).contentType("application/json").content(edited))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.supplierId").value(99101))
        .andExpect(jsonPath("$.data.detailAddress").value("三号园"));
  }

  @Test
  void supplierSelectionChecksOwnerDataScopeAndBothPermissionLayers() throws Exception {
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(SUPPLIER + "/supplier-options").header("Authorization", token)).andExpect(status().isForbidden());
    allowSupplierWarehouses();
    String foreign = SUPPLIER + "/" + addSupplierWarehouse(ADDRESS.replace("99101", "99102")).get("id").asLong();
    String item = SUPPLIER + "/" + addSupplierWarehouse(ADDRESS).get("id").asLong();
    jdbc.update("UPDATE employees SET data_permission='self' WHERE id=990000");
    sqlSession.clearCache();
    mvc.perform(get(SUPPLIER + "/supplier-options").header("Authorization", token))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data[*].name").value(org.hamcrest.Matchers.hasItem("甲供应商")))
        .andExpect(jsonPath("$.data[*].name").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.hasItem("乙供应商"))))
        .andExpect(jsonPath("$.data[*].contactPhone").doesNotExist());
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data[*].supplierId").value(org.hamcrest.Matchers.contains(99101)));
    for (String id : java.util.List.of("99102", "99103", "99104", "99105", "99999")) {
      for (var op : java.util.List.of(post(SUPPLIER), post(SUPPLIER + "/profile-check"), put(item))) {
        mvc.perform(op.header("Authorization", token).contentType("application/json").content(ADDRESS.replace("99101", id)))
            .andExpect(status().isBadRequest()).andExpect(header().string("X-Zdm-Invalid-Field", "supplierId"));
      }
    }
    mvc.perform(post(SUPPLIER).header("Authorization", token).contentType("application/json").content("{}"))
        .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors[*].field")
            .value(org.hamcrest.Matchers.containsInAnyOrder("supplierId", "regionCode", "detailAddress")));
    mvc.perform(delete(foreign).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(put(foreign).header("Authorization", token).contentType("application/json").content(ADDRESS))
        .andExpect(status().isForbidden());
    mvc.perform(patch(foreign + "/status").header("Authorization", token).contentType("application/json")
        .content("{\"status\":\"disabled\"}")).andExpect(status().isForbidden());
    var admin = "Bearer " + sessions.issue(accounts.findLatestEnabledByAccountId(1L));
    mvc.perform(get(SUPPLIER).header("Authorization", admin)).andExpect(status().isForbidden());
    jdbc.update("UPDATE roles SET function_permissions=? WHERE id=990000", PREFIX + "supplier.view");
    sqlSession.clearCache();
    mvc.perform(get(PATH).header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isOk());
    mvc.perform(get(SUPPLIER + "/supplier-options").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(get(item + "/delete-check").header("Authorization", token)).andExpect(status().isForbidden());
    mvc.perform(delete(item).header("Authorization", token)).andExpect(status().isForbidden());
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=? WHERE terminal='supply-chain'", ALL);
    sqlSession.clearCache();
    mvc.perform(get(SUPPLIER).header("Authorization", token)).andExpect(status().isForbidden());
  }
}

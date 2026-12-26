package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.SupplyChainTestSession;
import com.zdm.platform.auth.AuthAccountMapper;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.SessionTokenService;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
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
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@Transactional
class CatalogPricingLogApiTest extends SpringContainerTestSupport {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("pricing_log").withUsername("test").withPassword("test");
  @DynamicPropertySource static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", MYSQL::getJdbcUrl);
    registry.add("spring.datasource.username", MYSQL::getUsername);
    registry.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired JdbcTemplate jdbc;
  @Autowired ObjectMapper json;
  @Autowired FinishedOperationLogService finished;
  @Autowired AccessoryOperationLogService accessories;
  @Autowired SlabOperationLogService slabs;
  @Autowired CatalogPricingLogs logs;
  @Autowired MockMvc mvc;
  @Autowired AuthAccountMapper accounts;
  @Autowired org.apache.ibatis.session.SqlSession sqlSession;
  @Autowired SessionTokenService sessions;
  @AfterEach void clear() { SecurityContextHolder.clearContext(); }

  private void login(String client, String scope, String... grants) {
    var identity = new CurrentIdentity(1L, 1L, 1L, 1L, client, null, null, "定价测试甲", scope,
        List.of("OPERATOR"), List.of(grants));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity, null, List.of()));
  }

  private Map<String,Object> prices(boolean after) {
    var guide = List.of(
        Map.of("skuId",801,"price",after ? 28 : 20,"priceSource","manual","priceCoefficient",after ? 2.8 : 2),
        Map.of("skuId",802,"price",20,"priceSource",after ? "manual" : "auto","priceCoefficient",2),
        Map.of("skuId",803,"price",after ? new BigDecimal("0.00") : BigDecimal.ZERO,"priceSource","manual","priceCoefficient",0));
    return Map.of("状态","selling","销售规格",List.of(Map.of("skuId",801,"variantLabel","小号"),
        Map.of("skuId",802,"variantLabel","中号"),Map.of("skuId",803,"variantLabel","大号")),
        "指导价",guide, "层级价格",List.of(Map.of("skuId",801,"storeLevelId",72,"storeLevelName","A级门店",
            "price",after ? 15 : 14,"priceSource","auto","priceCoefficient",after ? 1.5 : 1.4)));
  }

  @ParameterizedTest @ValueSource(strings = {"finished","accessory"})
  void perSkuPagingAndIndependentDetailScope(String kind) {
    login("supply-chain","all","all");
    String resource = kind + "-products";
    if (kind.equals("finished")) {
      var item = new FinishedProduct();
      item.setName("洞石餐桌 803"); item.setId(992075L); item.setCreatedByAccountId(2L);
      finished.recordPriceOperation(item,prices(false),prices(true),"商品定价");
    } else {
      var item = new AccessoryProduct();
      item.setName("黄铜配件 803"); item.setId(992075L); item.setCreatedByAccountId(2L);
      accessories.recordPriceOperation(item,prices(false),prices(true),"商品定价");
    }
    var page = logs.list(resource,"992075","测试甲",null,null,2,1);
    assertThat(page.total()).isEqualTo(2);
    assertThat(page.records()).extracting(CatalogPricingLogs.Row::skuId).containsExactly(802L);
    long id = page.records().getFirst().id();
    assertThat(logs.list(resource,"801","",null,null,1,10).records()).extracting(CatalogPricingLogs.Row::label)
        .containsExactly("小号");
    assertThat(logs.list(resource,"803","",null,null,1,10).total()).isZero();
    assertThat(logs.detail(resource,id,801L).changes()).extracting(CatalogPriceChanges.Change::field)
        .containsExactly("指导价","A级门店");
    var changed = logs.detail(resource,id,802L).changes().getFirst();
    assertThat(changed.before().amount()).isEqualByComparingTo(changed.after().amount());
    assertThat(changed.before().source()).isEqualTo("auto");
    assertThat(changed.after().source()).isEqualTo("manual");
    assertThatThrownBy(() -> logs.detail(resource,id,803L)).isInstanceOf(AccessDeniedException.class);
    // Previously recorded snapshots have no compact index.
    jdbc.update("UPDATE " + kind + "_operation_logs SET operated_at='2026-12-25 16:00:00',"
        + "change_details=JSON_REMOVE(change_details,'$.\"销售规格\".pricingItems') WHERE id=?",id);
    var date = LocalDate.of(2026,12,26);
    assertThat(logs.list(resource,"992075","",date,date,1,10).total()).isEqualTo(2);
    assertThat(logs.list(resource,"801","",date,date,1,10).records()).extracting(CatalogPricingLogs.Row::skuId)
        .containsExactly(801L);
    assertThat(logs.list(resource,"992075","",null,date.minusDays(1),1,10).total()).isZero();
    login("supply-chain","self","all");
    assertThat(logs.list(resource,"992075","",null,null,1,10).total()).isZero();
    assertThatThrownBy(() -> logs.detail(resource,id,801L)).isInstanceOf(AccessDeniedException.class);
    login("admin","all","all");
    assertThatThrownBy(() -> logs.list(resource,"","",null,null,1,10)).isInstanceOf(AccessDeniedException.class);
    String prefix = "supply-chain." + (kind.equals("finished") ? "finished-stock" : "accessory") + "-pricing.";
    login("supply-chain","all",prefix+"all.view",prefix+"all.price");
    assertThatThrownBy(() -> logs.detail(resource,id,801L)).isInstanceOf(AccessDeniedException.class);
    login("supply-chain","all",prefix+"priced.view",prefix+"operation-log.view");
    assertThat(logs.list(resource,"992075","",null,null,1,10).total()).isZero();
  }

  @Test void slabSnapshotAndApiGrant() throws Exception {
    login("supply-chain","all","all");
    var before = new SlabInventory();
    var after = new SlabInventory();
    for (var item : List.of(before,after)) {
      item.setPublisherType("自主发布");
      item.setId(993075L); item.setName("鱼肚金"); item.setSerialNo("YDJ-075"); item.setSourceStatus("selling");
      item.setLengthMm(new BigDecimal("3200.00")); item.setWidthMm(new BigDecimal("1600")); item.setThicknessMm(new BigDecimal("18"));
      item.setGuidePrice(new BigDecimal("5280.00")); item.setGuidePriceCoefficient(new BigDecimal("3.00"));
    }
    before.setGuidePriceSource("auto"); after.setGuidePriceSource("manual");
    after.setMarkupPrices(List.of());
    slabs.record(after, "PRICE_UPDATE", "selling", "selling", null, null, "MANUAL",
        SlabInventoryLogDetails.collectChanges(before, List.of(), after));
    long id = logs.list("slabs","ydj-075","",null,null,1,10).records().getFirst().id();
    var row = logs.detail("slabs",id,null);
    assertThat(row.label()).isEqualTo("3200 × 1600 × 18 mm");
    assertThat(row.changes().getFirst().before().amount()).isEqualByComparingTo("5280");
    assertThat(row.changes().getFirst().after().source()).isEqualTo("manual");
    assertThatThrownBy(() -> logs.detail("slabs",id,123L)).isInstanceOf(IllegalArgumentException.class);
    clear();
    String token = "Bearer " + SupplyChainTestSession.create(jdbc,accounts,sessions);
    String endpoint = "/api/admin/pricing-logs/slabs";
    mvc.perform(get(endpoint).header("Authorization",token)).andExpect(status().isForbidden());
    String permission = "supply-chain.slab-pricing.operation-log.view";
    jdbc.update("UPDATE terminal_function_policies SET function_permissions=CONCAT(function_permissions,',',?) WHERE terminal='supply-chain'",permission);
    jdbc.update("UPDATE roles SET function_permissions=CONCAT(function_permissions,',',?) WHERE id=990000",permission);
    sqlSession.clearCache();
    String access = "Bearer " + sessions.issue(accounts.findByIdentityId(990000L));
    mvc.perform(get(endpoint).param("keyword","993075").header("Authorization",access))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1));
    mvc.perform(get(endpoint+"/"+id).header("Authorization",access)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.changes[0].after.source").value("manual"));
    mvc.perform(get("/api/admin/pricing-logs/accessory-products").header("Authorization",access)).andExpect(status().isForbidden());
  }
}

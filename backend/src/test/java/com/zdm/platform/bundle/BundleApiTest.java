package com.zdm.platform.bundle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import com.zdm.platform.inventory.StoreSelectionCatalog;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.context.*;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.*;

@SpringBootTest
@Testcontainers
class BundleApiTest extends SpringContainerTestSupport {
  @Container static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("bundle_api").withUsername("bundle_api").withPassword("bundle_api");
  @DynamicPropertySource static void datasource(DynamicPropertyRegistry r) {
    r.add("spring.datasource.url", MYSQL::getJdbcUrl);
    r.add("spring.datasource.username", MYSQL::getUsername);
    r.add("spring.datasource.password", MYSQL::getPassword);
  }
  @Autowired JdbcTemplate db;
  @Autowired BundleReader reader;
  @Autowired BundleOperations operations;
  @Autowired BundleController controller;
  @Autowired @Qualifier("requestMappingHandlerMapping")
  RequestMappingHandlerMapping requestMappings;

  @Test void memberSearchIsAvailableOnlyFromBundleManagementRoutes() {
    var paths = requestMappings.getHandlerMethods().entrySet().stream()
        .filter(entry -> BundleController.class.isAssignableFrom(entry.getValue().getBeanType()))
        .flatMap(entry -> entry.getKey().getPatternValues().stream()).toList();
    assertThat(paths).contains("/api/admin/store-bundles/page", "/api/admin/store-bundles/suggestions")
        .doesNotContain("/api/admin/store-bundles/related/{type}/{id}");
  }

  @AfterEach void logout(){SecurityContextHolder.clearContext();}
  private void login(long store,String... permissions) {
    var identity = new CurrentIdentity(1L,1L,1L,null,"admin",1L,store,"店员","self",List.of("STORE_ADMIN"),List.of(permissions));
    SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken(identity,null,List.of()));
  }
  private BundleOperations.Input member(long id){return new BundleOperations.Input("service:"+id,BigDecimal.ONE);}
  @Test void membersAreStoreScopedAndRestoreHasPerBundleResults() {
    long store=68930, other=68931;
    for(long id:List.of(store,other))db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,?,'cityPartner','enabled')",id,"测试门店"+id);
    for(int i=1;i<=3;i++)db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name) VALUES(?,1,?,?,?,1,'测试')",68940+i,store,"测试服务"+i,i-1);
    login(store);
    assertThatThrownBy(()->controller.catalog()).isInstanceOf(AccessDeniedException.class);
    login(store,BundleOperations.MANAGE);
    var scope=operations.store();
    String context=StoreSelectionCatalog.key(scope);
    var a=member(68941);var b=member(68942);var c=member(68943);
    var first=operations.save(context,null,List.of(a,b));
    var replacement=operations.save(context,null,List.of(a,c));
    operations.change(context,first,"shelf");
    assertThat(reader.search(scope,"selling","",a.id(),1).hits().getFirst().matches()).extracting(BundleReader.Bundle::id).containsExactly(first);
    var hit=reader.search(scope,"selling","服务1","",1).hits().getFirst();
    assertThat(hit.product().price()).containsExactly("0.00","0.00");
    assertThat(reader.suggest(scope,"selling","68943")).isEmpty();
    assertThat(reader.search(scope,"selling","服务3","",1).hits()).isEmpty();
    assertThatThrownBy(()->operations.save(context,null,List.of(b,a))).hasMessage("组合已存在");
    operations.change(context,first,"delete");
    operations.change(context,replacement,"delete");
    operations.save(context,null,List.of(b,a));
    var batch=controller.actions(new BundleController.Action(context,"restore-stock",List.of(first,replacement))).data();
    assertThat(batch.successCount()).isEqualTo(1);
    assertThat(batch.failures()).containsExactly(new BundleController.Failure(first,"组合已存在"));
    assertThat(reader.search(scope,"selling","",a.id(),1).hits()).isEmpty();
    login(other,BundleOperations.MANAGE);
    var otherScope=operations.store();
    assertThat(reader.search(otherScope,"all","","",1).total()).isZero();
    assertThatThrownBy(()->operations.change(context,first,"purge")).isInstanceOf(AccessDeniedException.class);
    assertThatThrownBy(()->operations.change(StoreSelectionCatalog.key(otherScope),first,"purge")).hasMessage("组合套装不存在");
    assertThatThrownBy(()->operations.save(StoreSelectionCatalog.key(otherScope),null,List.of(a,b))).hasMessage("商品当前不可挑选");
  }
  @Test void concurrentSavesKeepOneActiveCombination() throws Exception {
    long store=68939;
    db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,'并发门店','cityPartner','enabled')",store);
    for(long id:List.of(68961L,68962L))db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name) VALUES(?,1,?,?,0,1,'测试')",id,store,"服务"+id);
    login(store,BundleOperations.MANAGE);
    String context=StoreSelectionCatalog.key(operations.store());
    var start=new java.util.concurrent.CyclicBarrier(2);
    try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)) {
      java.util.concurrent.Callable<String> save=()->{
        login(store,BundleOperations.MANAGE);
        try {
          start.await(10,java.util.concurrent.TimeUnit.SECONDS);
          operations.save(context,null,List.of(member(68961),member(68962)));
          return "saved";
        } catch(IllegalArgumentException ex) {return ex.getMessage();}
        finally {logout();}
      };
      var first=pool.submit(save);var second=pool.submit(save);
      assertThat(List.of(first.get(15,java.util.concurrent.TimeUnit.SECONDS),second.get(15,java.util.concurrent.TimeUnit.SECONDS)))
          .containsExactlyInAnyOrder("saved","组合已存在");
    }
    assertThat(reader.search(operations.store(),"all","","",1).total()).isOne();
  }
  @Test void invalidQuantityAndUnpricedSku() {
    assertThatThrownBy(()->BundleOperations.validate(List.of(member(1),new BundleOperations.Input("accessory:2",new BigDecimal("1.5")))))
        .hasMessage("默认数量须为正整数");
    assertThat(BundleCatalog.prices(41L,Arrays.asList(BigDecimal.ONE,null))).isNull();
    assertThat(BundleCatalog.prices(null,List.of(BigDecimal.ONE))).isNull();
  }
}

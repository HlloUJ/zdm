package com.zdm.platform.bundle;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.contains;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import com.zdm.platform.inventory.StoreAccessoryProductService;
import com.zdm.platform.inventory.StoreFinishedProductService;
import com.zdm.platform.inventory.StoreProductDetailAccess;
import com.zdm.platform.inventory.StoreSelectionCatalog;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.support.SpringContainerTestSupport;
import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
@org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc(addFilters = false)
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
  @Autowired org.springframework.test.web.servlet.MockMvc mvc;
  @Autowired BundleReader reader;
  @Autowired BundleOperations operations;
  @Autowired BundleController controller;
  @Autowired StoreFinishedProductService finishedProducts;
  @Autowired StoreAccessoryProductService accessoryProducts;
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
    assertThatThrownBy(()->controller.catalog(false,null)).isInstanceOf(AccessDeniedException.class);
    login(store,BundleOperations.MANAGE);
    var scope=operations.store();
    String context=StoreSelectionCatalog.key(scope);
    var a=member(68941);var b=member(68942);var c=member(68943);
    var first=operations.save(context,null,List.of(a,b));
    var replacement=operations.save(context,null,List.of(a,c));
    operations.change(context,first,"shelf");
    assertThat(reader.search(scope,"selling","",a.id(),1,10).hits().getFirst().matches()).extracting(BundleReader.Bundle::id).containsExactly(first);
    var hit=reader.search(scope,"selling","服务1","",1,10).hits().getFirst();
    assertThat(hit.product().price()).containsExactly("0.00","0.00");
    assertThat(reader.suggest(scope,"selling","68943")).isEmpty();
    assertThat(reader.search(scope,"selling","服务3","",1,10).hits()).isEmpty();
    assertThatThrownBy(()->operations.save(context,null,List.of(b,a))).hasMessage("组合已存在");
    operations.change(context,first,"delete");
    operations.change(context,replacement,"delete");
    operations.save(context,null,List.of(b,a));
    var batch=controller.actions(new BundleController.Action(context,"restore-stock",List.of(first,replacement))).data();
    assertThat(batch.successCount()).isEqualTo(1);
    assertThat(batch.failures()).containsExactly(new BundleController.Failure(first,"组合已存在"));
    assertThat(reader.search(scope,"selling","",a.id(),1,10).hits()).isEmpty();
    login(other,BundleOperations.MANAGE);
    var otherScope=operations.store();
    assertThat(reader.search(otherScope,"all","","",1,10).total()).isZero();
    assertThatThrownBy(()->operations.change(context,first,"purge")).isInstanceOf(AccessDeniedException.class);
    assertThatThrownBy(()->operations.change(StoreSelectionCatalog.key(otherScope),first,"purge")).hasMessage("组合套装不存在");
    assertThatThrownBy(()->operations.save(StoreSelectionCatalog.key(otherScope),null,List.of(a,b))).hasMessage("商品当前不可挑选");
  }
  @Test void pageSizePaginatesBundlesAndMemberGroupsAndKeepsRecycleUngrouped() throws Exception {
    long store = 68360;
    int firstId = 683600;
    db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,'分页门店','cityPartner','enabled')", store);
    // A shared member and a different second member make group counts differ from bundle counts.
    for (int i = 0; i <= 53; i++) {
      db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name)"
          + " VALUES(?,1,?,?,1,1,'店员')", firstId + i, store, "分页服务" + i);
    }
    for (int i = 1; i <= 76; i++) {
      boolean recycled = i > 53;
      int member = firstId + (recycled ? i - 53 : i);
      int bundle = firstId + i;
      db.update("INSERT INTO store_bundles(id,store_id,tenant_id,shelf,member_signature,created_at)"
          + " VALUES(?,?,1,?,?,'2026-01-01 00:00:00')",bundle,store,recycled ? "recycle" : "warehouse",String.valueOf(bundle));
      db.update("INSERT INTO store_bundle_members(bundle_id,member_type,product_id,product_name,quantity,position_index)"
          + " VALUES(?,'service',?,'公共服务',1,0),(?,'service',?,'搭配服务',1,1)",bundle,firstId,bundle,member);
    }
    login(store, BundleOperations.MANAGE);
    String path = "/api/admin/store-bundles/page";
    mvc.perform(get(path)).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.page.total").value(53))
        .andExpect(jsonPath("$.data.page.bundles.length()").value(10));
    mvc.perform(get(path).param("pageSize","20").param("page","2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.page.bundles.length()").value(20))
        .andExpect(jsonPath("$.data.page.bundles[0].id").value(firstId + 33));
    mvc.perform(get(path).param("pageSize","50").param("page","2")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.page.bundles.length()").value(3))
        .andExpect(jsonPath("$.data.page.bundles[0].id").value(firstId + 3));

    var grouped = reader.search(operations.store(),"all","分页","",1,20);
    assertThat(grouped.total()).isEqualTo(54);
    assertThat(grouped.hits()).hasSize(20);
    assertThat(grouped.hits().getFirst().matches()).hasSize(53);
    mvc.perform(get(path).param("keyword","分页").param("pageSize","20").param("page","2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.hits.length()").value(20))
        .andExpect(jsonPath("$.data.page.hits[0].product.id").value("service:" + (firstId + 20)));
    mvc.perform(get(path).param("tab","recycle").param("keyword","分页").param("pageSize","20").param("page","2"))
        .andExpect(status().isOk()).andExpect(jsonPath("$.data.page.total").value(23))
        .andExpect(jsonPath("$.data.page.bundles.length()").value(3))
        .andExpect(jsonPath("$.data.page.bundles[0].id").value(firstId + 56))
        .andExpect(jsonPath("$.data.page.hits.length()").value(0));
    mvc.perform(get(path).param("pageSize","15")).andExpect(status().isBadRequest());
    mvc.perform(get(path).param("page","0")).andExpect(status().isBadRequest());
  }
  private void pricedMember(String type, long store, long product) {
    db.update("""
        INSERT INTO %1$s_product_variants(id,%1$s_product_id,variant_label,stock,cost_price)
        SELECT id,id,'在售规格',total_stock,10 FROM %1$s_products WHERE id=?
        AND NOT EXISTS (SELECT 1 FROM %1$s_product_variants WHERE id=?)
        """.formatted(type),product,product);
    com.zdm.platform.inventory.SupplyCatalogFixture.ready(db,type,store,product,68800);
    db.update("""
        INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
        VALUES(?,?,?,100,'manual',1)
        """.formatted(type),store,product,product);
  }

  @Test void productMembersUseTheirOwnStoreListingAcrossUpstreamPurgeAndReselection() {
    long a=68101, b=68102, source=68109;
    db.update("INSERT INTO finished_products(id,name,total_stock,source_status,status,operations_deleted) VALUES(?,'两店商品',2,'selling','recycle',TRUE)",source);
    for (long store : List.of(a,b)) {
      db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,?,'cityPartner','enabled')",store,"成员门店"+store);
      db.update("INSERT INTO store_finished_products(edit_version,tenant_id,store_id,finished_product_id,status,selected_by_account_id) VALUES(UUID(),1,?,?,'selling',1)",store,source);
      db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name) VALUES(?,1,?,'搭配服务',1,1,'店员')",store,store);
      pricedMember("finished",store,source);
      login(store,BundleOperations.MANAGE);
      String context=StoreSelectionCatalog.key(operations.store());
      long bundle=operations.save(context,null,List.of(new BundleOperations.Input("finished:"+source,BigDecimal.valueOf(2)),member(store)));
      operations.change(context,bundle,"shelf");
    }
    db.update("UPDATE finished_products SET source_status='purged' WHERE id=?",source);
    assertThat(catalogIds(true)).doesNotContain("finished:"+source);
    assertThat(reader.search(operations.store(),"selling","","",1,10).bundles().getFirst().members())
        .anyMatch(member -> member.product().id().equals("finished:"+source) && !"已上架".equals(member.product().sourceStatus()));
    db.update("UPDATE finished_products SET source_status='selling' WHERE id=?",source);
    db.update("UPDATE store_finished_products SET status='recycle' WHERE store_id=? AND finished_product_id=?",b,source);
    login(b,BundleOperations.MANAGE);
    var scope=operations.store();
    var old=reader.search(scope,"selling","","",1,10).bundles().getFirst();
    var product=old.members().stream().filter(m->m.product().id().equals("finished:"+source)).findFirst().orElseThrow();
    assertThat(product.product().sourceStatus()).isEqualTo("回收站");
    assertThat(product.quantity()).isEqualTo(2);
    db.update("UPDATE finished_products SET name='门店当前商品' WHERE id=?",source);
    assertThat(reader.suggest(scope,"selling","两店商品")).isEmpty();
    assertThat(reader.suggest(scope,"selling","门店当前")).extracting(BundleCatalog.Product::name)
        .containsExactly("门店当前商品");
    assertThat(reader.search(scope,"selling","门店当前","",1,10).hits().getFirst().product().name())
        .isEqualTo("门店当前商品");
    var editor = controller.catalog(false,old.id()).data().bundle();
    assertThat(editor.members().getFirst().product().sourceStatus()).isEqualTo("回收站");
    assertThat(editor.members().getFirst().product().name()).isEqualTo("门店当前商品");
    assertThatThrownBy(()->operations.save(StoreSelectionCatalog.key(scope),null,List.of(new BundleOperations.Input("finished:"+source,BigDecimal.ONE),member(b)))).hasMessage("商品当前不可挑选");
    db.update("DELETE FROM store_finished_products WHERE store_id=? AND finished_product_id=?",b,source);
    var deleted=reader.search(scope,"selling","","",1,10).bundles().getFirst().members().getFirst();
    assertThat(deleted.product().sourceStatus()).isEqualTo("彻底删除");
    assertThat(deleted.quantity()).isEqualTo(2);
    assertThat(reader.suggest(scope,"selling","两店商品")).containsExactly(deleted.product());
    assertThat(reader.suggest(scope,"selling","门店当前")).isEmpty();
    assertThat(controller.catalog(false,old.id()).data().bundle().members().getFirst()).isEqualTo(deleted);
    db.update("INSERT INTO store_finished_products(edit_version,tenant_id,store_id,finished_product_id,status,selected_by_account_id) VALUES(UUID(),1,?,?,'selling',1)",b,source);
    assertThat(catalogIds(true)).doesNotContain("finished:"+source);
    pricedMember("finished",b,source);
    var after=reader.search(scope,"selling","","",1,10).bundles().getFirst();
    assertThat(after.id()).isEqualTo(old.id());
    assertThat(after.members().stream().filter(m->m.product().id().equals("finished:"+source)).findFirst().orElseThrow().product().sourceStatus()).isEqualTo("已上架");
    login(a,BundleOperations.MANAGE);
    var other=reader.search(operations.store(),"selling","","",1,10).bundles().getFirst();
    assertThat(other.members().stream().filter(m->m.product().id().equals("finished:"+source)).findFirst().orElseThrow().product().sourceStatus()).isEqualTo("已上架");
  }

  @Test void creationRequiresListedStockAndKeepsReturnedMembersInExistingBundles() {
    long store = 68200;
    db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,'套装门店','cityPartner','enabled')", store);
    db.update("""
        INSERT INTO finished_products(id,name,total_stock,source_status,status) VALUES
        (68201,'上架成品',2,'selling','selling'),
        (68202,'仓库成品',2,'selling','selling'),
        (68203,'售完成品',0,'soldOut','selling')
        """);
    db.update("""
        INSERT INTO store_finished_products(edit_version,tenant_id,store_id,finished_product_id,status,selected_by_account_id) VALUES
        (UUID(),1,68200,68201,'selling',1),
        (UUID(),1,68200,68202,'warehouse',1),
        (UUID(),1,68200,68203,'selling',1)
        """);
    db.update("""
        INSERT INTO accessory_products(id,name,total_stock,source_status,status) VALUES
        (68201,'上架配件',2,'selling','selling')
        """);
    db.update("""
        INSERT INTO store_accessory_products(edit_version,tenant_id,store_id,accessory_product_id,status,selected_by_account_id)
        VALUES(UUID(),1,68200,68201,'selling',1)
        """);
    db.update("""
        INSERT INTO store_services(id,tenant_id,store_id,name,price,enabled,created_by_account_id,creator_name) VALUES
        (68201,1,68200,'启用服务',1,TRUE,1,'店员'),
        (68202,1,68200,'停用服务',1,FALSE,1,'店员')
        """);

    login(store, BundleOperations.MANAGE);
    var scope = operations.store();
    var context = StoreSelectionCatalog.key(scope);
    for (long product : List.of(68201L,68202L,68203L)) pricedMember("finished",store,product);
    pricedMember("accessory",store,68201L);
    var finished = new BundleOperations.Input("finished:68201", BigDecimal.valueOf(2));
    var accessory = new BundleOperations.Input("accessory:68201", BigDecimal.ONE);
    var warehouse = new BundleOperations.Input("finished:68202", BigDecimal.ONE);
    var soldOut = new BundleOperations.Input("finished:68203", BigDecimal.ONE);
    var enabled = member(68201);

    assertThat(catalogIds(true)).containsExactlyInAnyOrder(finished.id(), accessory.id(), enabled.id());
    assertThat(catalogIds(false)).contains(warehouse.id(), soldOut.id());
    for (var unavailable : List.of(warehouse, soldOut, member(68202))) {
      assertThatThrownBy(() -> operations.save(context, null, List.of(unavailable, enabled)))
          .hasMessage("商品当前不可挑选");
    }

    long bundle = operations.save(context, null, List.of(finished, accessory, enabled));
    operations.change(context, bundle, "shelf");
    finishedProducts.changeStatus(68201L, "offShelf", "季节性调整", null);
    accessoryProducts.changeStatus(68201L, "recycle", null, null);
    accessoryProducts.changeStatus(68201L, "warehouse", null, null);

    var retained = reader.search(scope, "selling", "", "", 1,10).bundles().getFirst();
    assertThat(retained.id()).isEqualTo(bundle);
    assertThat(retained.members()).filteredOn(m -> !m.product().kind().equals("服务"))
        .allSatisfy(m -> assertThat(m.product().sourceStatus()).isEqualTo("已放入仓库"));
    assertThat(retained.members()).extracting(BundleReader.Member::quantity).containsExactly(2, 1, 1);
    assertThat(catalogIds(false)).contains(warehouse.id(), soldOut.id()).doesNotContain(finished.id(), accessory.id());
    assertThat(operations.save(context, bundle, List.of(finished, accessory, enabled))).isEqualTo(bundle);
    assertThat(operations.save(context, bundle, List.of(accessory, warehouse, enabled))).isEqualTo(bundle);
    assertThatThrownBy(() -> operations.save(context, bundle, List.of(finished, accessory, enabled)))
        .hasMessage("商品当前不可挑选");
  }

  private List<String> catalogIds(boolean creating) {
    return controller.catalog(creating,null).data().products().stream().map(BundleCatalog.Product::id).toList();
  }

  @Test void detailUsesCurrentStorePricesAndPendingSpecsWithTheSameProductViewGrant() throws Exception {
    long store = 68700;
    long other = 68701;
    long accessory = 68710;
    for (long id : List.of(store, other)) {
      db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,?,'cityPartner','enabled')", id, "详情门店" + id);
      db.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(?,?,'accessory','配件分类')", id, id);
    }
    db.update("""
        INSERT INTO accessory_products(id,name,total_stock,source_status,status)
        VALUES (?,'本店配件',2,'selling','selling')
        """, accessory);
    db.update("""
        INSERT INTO accessory_product_variants(id,accessory_product_id,variant_label,stock,cost_price,spec_deleted)
        VALUES (68711,?,'当前规格',2,10,FALSE),(68712,?,'旧规格',1,10,TRUE)
        """, accessory, accessory);
    for (long id : List.of(store, other)) {
      com.zdm.platform.inventory.SupplyCatalogFixture.ready(db,"accessory",id,accessory,68800);
      db.update("""
          INSERT INTO store_accessory_products(edit_version,tenant_id,store_id,accessory_product_id,status,
            selected_by_account_id,store_category_id)
          VALUES(UUID(),1,?,?,'selling',1,?)
          """, id, accessory, id);
      db.update("""
          INSERT INTO store_accessory_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
          VALUES(?,?,68711,?,'manual',1)
          """, id, accessory, id == store ? 110 : 220);
    }
    db.update("""
        INSERT INTO catalog_spec_tasks(product_kind,product_id,tenant_id,store_id,sku_id,task_state,snapshot,handled)
        VALUES('accessory',?,1,?,68712,'removed',
          JSON_OBJECT('variant',JSON_OBJECT('skuId',68712,'variantLabel','旧规格','salePrice',130,'stock',1)),FALSE),
          ('accessory',?,1,?,68712,'removed',
          JSON_OBJECT('variant',JSON_OBJECT('skuId',68712,'variantLabel','旧规格','salePrice',230,'stock',1)),TRUE)
        """, accessory, store, accessory, other);
    String path = "/api/admin/store-bundles/products/accessory/" + accessory;

    login(store, BundleOperations.MANAGE, "store.accessory-management.selling.view");
    assertThatThrownBy(() -> controller.detail("accessory", accessory, true)).isInstanceOf(AccessDeniedException.class);
    for (long id : List.of(store, other)) {
      login(id, BundleOperations.MANAGE, "store.accessory-management.selling.view", "store.accessory-management.selling.edit");
      var detail = controller.detail("accessory", accessory, true).data();
      var list = controller.catalog(true, null).data();
      assertThat(detail.context()).isEqualTo(list.context());
      assertThat(detail.product()).isEqualTo(list.products().getFirst());
      assertThat(detail.canAdd()).isTrue();
      mvc.perform(get(path).param("creating", "true"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.data.product.price[0]").value(id == store ? "110.00" : "220.00"))
          .andExpect(jsonPath("$.data.information.skus.length()").value(1))
          .andExpect(jsonPath("$.data.information.specChanges[0].handled").value(id == other))
          .andExpect(jsonPath("$.data.information.specChanges[0].snapshot.variant.salePrice").value(id == store ? 130 : 230));
    }
    db.update("UPDATE accessory_product_variants SET stock=0 WHERE accessory_product_id=?",accessory);
    db.update("UPDATE accessory_products SET total_stock=0 WHERE id=?", accessory);
    login(store, BundleOperations.MANAGE, "store.accessory-management.sold-out.view", "store.accessory-management.sold-out.detail");
    assertThat(accessoryProducts.detail(accessory).specChanges()).isEmpty();
    mvc.perform(get(path).param("creating", "true")).andExpect(status().isOk())
        .andExpect(jsonPath("$.data.product.sourceStatus").value("已售完"))
        .andExpect(jsonPath("$.data.canAdd").value(false))
        .andExpect(jsonPath("$.data.information.totalStock").value(0))
        .andExpect(jsonPath("$.data.information.specChanges[0].snapshot.variant.variantLabel").value("旧规格"));
  }

  @ParameterizedTest
  @ValueSource(strings = {"finished", "accessory"})
  void bundleSpecsBecomeVisibleOnlyAfterThisStoreConfirmsThem(String type) throws Exception {
    long store = type.equals("finished") ? 68720 : 68730;
    long other = store + 1;
    long product = store + 2;
    long firstSku = store + 3;
    long addedSku = store + 4;
    long lastSku = store + 5;
    db.update("""
        INSERT INTO %s_products(id,name,total_stock,source_status,status)
        VALUES(?,'规格确认测试商品',6,'selling','selling')
        """.formatted(type), product);
    db.update("""
        INSERT INTO %s_product_variants(id,%s_product_id,variant_label,stock,cost_price,sku_order)
        VALUES(?,?,'原规格一',1,10,10),(?,?,'原规格二',2,10,30),(?,?,'新增规格',3,10,20)
        """.formatted(type, type), firstSku, product, lastSku, product, addedSku, product);
    for (long id : List.of(store, other)) {
      db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,?,'cityPartner','enabled')", id, "规格确认门店" + id);
      com.zdm.platform.inventory.SupplyCatalogFixture.ready(db,type,id,product,68800);
      db.update("INSERT INTO store_categories(id,store_id,scope,name) VALUES(?,?,?,'门店分类')", id, id, type);
      db.update("""
          INSERT INTO store_%s_products(edit_version,tenant_id,store_id,%s_product_id,status,selected_by_account_id,store_category_id)
          VALUES(UUID(),1,?,?,'selling',1,?)
          """.formatted(type, type), id, product, id);
      db.update("""
          INSERT INTO store_%s_sale_prices(store_id,product_id,sku_id,sale_price,price_mode,updated_by_account_id)
          VALUES(?,?,?,100,'manual',1),(?,?,?,150,'manual',1)
          """.formatted(type), id, product, firstSku, id, product, lastSku);
      db.update("""
          INSERT INTO catalog_spec_tasks(product_kind,product_id,tenant_id,store_id,sku_id,task_state,handled)
          VALUES(?,?,1,?,?,'pricing',FALSE)
          """, type, product, id, addedSku);
    }
    db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name) VALUES(?,1,?,'组合测试服务',0,1,'测试')", store, store);
    String grant = ("finished".equals(type) ? StoreProductDetailAccess.FINISHED : StoreProductDetailAccess.ACCESSORY) + ".selling.";
    login(store, BundleOperations.MANAGE, grant + "view", grant + "edit");
    var context = StoreSelectionCatalog.key(operations.store());
    long bundle = operations.save(context, null, List.of(new BundleOperations.Input(type + ":" + product, BigDecimal.ONE), member(store)));
    var oldPrices = List.of("100.00", "150.00");
    var oldLabels = List.of("原规格一", "原规格二");
    assertBundleSpecs(type, product, oldPrices, oldLabels, 3);
    assertThat(reader.search(operations.store(), "all", "", "", 1, 10).bundles())
        .filteredOn(row -> row.id() == bundle).singleElement()
        .satisfies(row -> assertThat(row.members()).extracting(m -> m.product().price()).contains(oldPrices));

    if ("finished".equals(type)) {
      var detail = finishedProducts.detail(product);
      assertThat(detail.skus()).extracting(StoreFinishedProductService.SkuPrice::skuId).contains(addedSku);
      finishedProducts.saveEdit(product, store,
          List.of(new StoreFinishedProductService.SalePriceInput(addedSku, new BigDecimal("250"), "manual", BigDecimal.ONE)),
          detail.specRevision(), List.of(), detail.editVersion());
    } else {
      var detail = accessoryProducts.detail(product);
      assertThat(detail.skus()).extracting(StoreAccessoryProductService.SkuPrice::skuId).contains(addedSku);
      accessoryProducts.saveEdit(product, store,
          List.of(new StoreAccessoryProductService.SalePriceInput(addedSku, new BigDecimal("250"), "manual", BigDecimal.ONE)),
          detail.specRevision(), List.of(), detail.editVersion());
    }
    var confirmedPrices = List.of("100.00", "250.00");
    assertBundleSpecs(type, product, confirmedPrices, List.of("原规格一", "新增规格", "原规格二"), 6);
    assertThat(reader.search(operations.store(), "all", "", "", 1, 10).bundles())
        .filteredOn(row -> row.id() == bundle).singleElement()
        .satisfies(row -> assertThat(row.members()).extracting(m -> m.product().price()).contains(confirmedPrices));

    login(other, BundleOperations.MANAGE, grant + "view", grant + "edit");
    assertBundleSpecs(type, product, oldPrices, oldLabels, 3);
  }

  private void assertBundleSpecs(String type, long product, List<String> prices, List<String> labels, int stock)
      throws Exception {
    assertThat(controller.catalog(true, null).data().products())
        .filteredOn(row -> row.id().equals(type + ":" + product)).singleElement()
        .satisfies(row -> assertThat(row.price()).isEqualTo(prices));
    for (boolean creating : List.of(true, false)) {
      mvc.perform(get("/api/admin/store-bundles/products/" + type + "/" + product)
          .param("creating", Boolean.toString(creating)))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.data.product.price").value(contains(prices.toArray(String[]::new))))
          .andExpect(jsonPath("$.data.information.skus[*].label").value(contains(labels.toArray(String[]::new))))
          .andExpect(jsonPath("$.data.information.totalStock").value(stock));
    }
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
    assertThat(reader.search(operations.store(),"all","","",1,10).total()).isOne();
  }
  @Test void invalidQuantityAndUnpricedSku() {
    assertThatThrownBy(()->BundleOperations.validate(List.of(member(1),new BundleOperations.Input("accessory:2",new BigDecimal("1.5")))))
        .hasMessage("默认数量须为正整数");
    assertThat(BundleCatalog.prices(41L,Arrays.asList(BigDecimal.ONE,null))).isNull();
    assertThat(BundleCatalog.prices(null,List.of(BigDecimal.ONE))).isNull();
  }
}

package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
class StoreSelectionCenterTest {
  @Container private static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("selection_center").withUsername("selection_test").withPassword("selection_test");
  private final ThreadLocal<CityPartnerStoreScope.Store> identity = ThreadLocal.withInitial(() -> new CityPartnerStoreScope.Store(1L, 10L, 1L, 1L, "员工"));
  private JdbcTemplate jdbc;
  private StoreSelectionCatalog catalog;
  private StoreSelectionService service;
  private StoreFinishedProductService finished;
  private CatalogSpecChanges specChanges;
  private PermissionGuard guard;
  private DataSourceTransactionManager transactions;
  private com.zdm.platform.storeexit.StoreExitTargetService targets;

  @BeforeEach
  void setup() throws Exception {
    var datasource = new DriverManagerDataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    jdbc = org.mockito.Mockito.spy(new JdbcTemplate(datasource));
    for (String table : List.of("catalog_spec_tasks", "finished_product_variants", "accessory_product_variants", "store_selection_batch_items", "store_selection_batches", "store_selection_items", "store_finished_products", "store_accessory_products", "finished_products", "accessory_products", "product_categories", "stores", "accounts")) {
      jdbc.execute("DROP TABLE IF EXISTS " + table);
    }
    String migration = Files.readString(Path.of("src/main/resources/db/migration/V173__store_selection_center.sql"));
    for (String sql : migration.split(";")) { if (!sql.isBlank()) { jdbc.execute(sql); } }
    jdbc.execute("ALTER TABLE store_selection_batch_items DROP COLUMN listing_id");
    jdbc.execute("CREATE TABLE stores(id BIGINT PRIMARY KEY,tenant_id BIGINT,name VARCHAR(60))");
    jdbc.update("INSERT INTO stores VALUES(10,1,'门店甲'),(20,1,'门店乙')");
    jdbc.execute("CREATE TABLE accounts(id BIGINT PRIMARY KEY,display_name VARCHAR(80) NOT NULL)");
    jdbc.update("INSERT INTO accounts VALUES(1,'员工甲'),(2,'员工乙'),(3,'员工丙')");
    jdbc.execute("CREATE TABLE product_categories(id BIGINT,parent_id BIGINT,scope VARCHAR(16),name VARCHAR(60),tenant_id BIGINT,sort_order INT,deleted_at DATETIME)");
    jdbc.update("INSERT INTO product_categories(id,parent_id,scope,name,tenant_id,sort_order) VALUES(1,NULL,'finished','桌',NULL,0),(2,1,'finished','餐桌',NULL,0),(3,2,'finished','岩板餐桌',NULL,0),(4,3,'finished','白色',NULL,0),(5,NULL,'accessory','桌脚',NULL,0)");
    for (String type : List.of("finished", "accessory")) {
      jdbc.execute("CREATE TABLE " + type + "_products(id BIGINT PRIMARY KEY,name VARCHAR(100),category_id BIGINT,created_at DATETIME(6),total_stock INT,source_status VARCHAR(16),status VARCHAR(16),operations_deleted BOOLEAN,operations_invalidated_at DATETIME(6), main_image_media_id BIGINT,supply_sold_out BOOLEAN DEFAULT FALSE,inventory_opened BOOLEAN NOT NULL DEFAULT TRUE)");
      jdbc.execute("CREATE TABLE store_" + type + "_products(store_id BIGINT," + type + "_product_id BIGINT,selection_generation BIGINT DEFAULT 0,status VARCHAR(16),PRIMARY KEY(store_id," + type + "_product_id))");
    }
    jdbc.execute("CREATE TABLE catalog_spec_tasks(product_kind VARCHAR(20),product_id BIGINT,store_id BIGINT,sku_id BIGINT,task_state VARCHAR(20),handled BOOLEAN)");
    for (String type : List.of("finished","accessory")) {
      jdbc.execute("CREATE TABLE " + type + "_product_variants(id BIGINT PRIMARY KEY, " + type + "_product_id BIGINT,stock INT,allow_oversell BOOLEAN DEFAULT FALSE,spec_deleted BOOLEAN DEFAULT FALSE,inventory_opened BOOLEAN NOT NULL DEFAULT TRUE)");
    }
    seed("finished", 1, "餐桌", 4, "2026-01-01 00:00:00");
    seed("accessory", 1, "桌脚", 5, "2026-02-01 00:00:00");
    var scopes = mock(CityPartnerStoreScope.class); when(scopes.require()).thenAnswer(i -> identity.get());
    guard = mock(PermissionGuard.class); when(guard.hasPermission(any())).thenReturn(true);
    finished = mock(StoreFinishedProductService.class);
    var accessory = mock(StoreAccessoryProductService.class);
    when(finished.selectionCenterDetail(anyLong())).thenAnswer(i -> finishedDetail(i.getArgument(0)));
    when(accessory.selectionCenterDetail(anyLong())).thenAnswer(i -> new StoreAccessoryProductService.PoolDetail(i.getArgument(0),"配件","",10,null,List.of(),null,"","桌脚",Map.of(),List.of(),List.of(),List.of(new StoreAccessoryProductService.PoolSku(1L,"金属",10,null,new BigDecimal("12"),"single",Map.of(),null,null,null,null)),Map.of(),"门店级别"));
    org.mockito.Mockito.doAnswer(i -> {
      Long id = i.getArgument(0);
      jdbc.update("INSERT INTO store_finished_products(store_id,finished_product_id,status) VALUES(?,?,'warehouse')", identity.get().storeId(), id);
      return null;
    }).when(finished).selectFromCenter(anyLong());
    org.mockito.Mockito.doAnswer(i -> {
      Long id = i.getArgument(0);
      jdbc.update("INSERT INTO store_accessory_products(store_id,accessory_product_id,status) VALUES(?,?,'warehouse')", identity.get().storeId(), id);
      return null;
    }).when(accessory).selectFromCenter(anyLong());

    specChanges = mock(CatalogSpecChanges.class);
    when(finished.selectionCenterMetadata(anyLong(), any(), anyBoolean())).thenAnswer(i -> finishedDetail(i.getArgument(0)));
    when(accessory.selectionCenterMetadata(anyLong(), any(), anyBoolean())).thenAnswer(i -> accessory.selectionCenterDetail(i.getArgument(0)));
    when(specChanges.selectionSpecs(any(), any(), anyLong())).thenAnswer(i -> {
      CatalogSpecChanges.Kind kind = i.getArgument(0);
      List<Long> productIds = i.getArgument(1);
      var variant = new ObjectMapper().createObjectNode().put("stock", 10).put("displayMode", "single");
      var price = new BigDecimal(kind == CatalogSpecChanges.Kind.FINISHED ? "20" : "12");
      Map<Long, List<CatalogSpecChanges.SelectionSpec>> result = new java.util.HashMap<>();
      productIds.forEach(id -> result.put(id, List.of(new CatalogSpecChanges.SelectionSpec(id, variant, null, price))));
      return result;
    });
    catalog = new StoreSelectionCatalog(jdbc, scopes, guard, finished, accessory, specChanges, mock(com.zdm.platform.media.MediaAssetService.class), new ObjectMapper());
    transactions = new DataSourceTransactionManager(datasource);
    targets = org.mockito.Mockito.spy(new com.zdm.platform.storeexit.StoreExitTargetService(jdbc,
        mock(com.zdm.platform.storeexit.StoreExitRecoveryState.class)));
    service = new StoreSelectionService(jdbc,catalog,finished,accessory,transactions,targets);
  }

  @Test void deletionHoldingRootRejectsLateAddAndBatchCreation() throws Exception {
    service.add(context(), "finished", 1L);
    for (boolean join : List.of(false, true)) {
      if (join) { jdbc.update("INSERT INTO stores VALUES(10,1,'门店甲')"); }
      var attempted = new java.util.concurrent.CountDownLatch(1);
      org.mockito.Mockito.doAnswer(call -> { attempted.countDown(); return call.callRealMethod(); }).when(targets).lockStore(10L);
      var pending = new java.util.concurrent.atomic.AtomicReference<java.util.concurrent.Future<?>>();
      try (var executor = Executors.newSingleThreadExecutor()) {
        new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
          jdbc.queryForList("SELECT id FROM stores WHERE id=10 FOR UPDATE");
          pending.set(executor.submit(() -> {
            employee(1,10);
            if (join) { service.join(context(), "late-batch-request-01"); }
            else { service.add(context(), "accessory", 1L); }
          }));
          await(attempted);
          jdbc.update("DELETE FROM store_selection_items WHERE store_id=10");
          jdbc.update("DELETE FROM stores WHERE id=10");
        });
        assertThatThrownBy(() -> pending.get().get(10, java.util.concurrent.TimeUnit.SECONDS))
            .isInstanceOf(java.util.concurrent.ExecutionException.class)
            .hasCauseInstanceOf(org.springframework.security.access.AccessDeniedException.class);
      }
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE store_id=10", Long.class)).isZero();
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_batches WHERE store_id=10", Long.class)).isZero();
    }
  }

  @Test void acceptedAddFinishesBeforeDeletionCapturesAndCleansItsRows() throws Exception {
    var writerLocked = new java.util.concurrent.CountDownLatch(1);
    var deleteAttempted = new java.util.concurrent.CountDownLatch(1);
    org.mockito.Mockito.doAnswer(call -> {
      writerLocked.countDown(); await(deleteAttempted); return finishedDetail(call.getArgument(0));
    }).when(finished).selectionCenterDetail(1L);
    try (var executor = Executors.newFixedThreadPool(2)) {
      var writer = executor.submit(() -> { employee(1,10); service.add(context(),"finished",1L); });
      await(writerLocked);
      var deletion = executor.submit(() -> new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
        deleteAttempted.countDown();
        jdbc.queryForList("SELECT id FROM stores WHERE id=10 FOR UPDATE");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE store_id=10",Long.class)).isEqualTo(1);
        jdbc.update("DELETE FROM store_selection_items WHERE store_id=10");
        jdbc.update("DELETE FROM stores WHERE id=10");
      }));
      writer.get(10,java.util.concurrent.TimeUnit.SECONDS); deletion.get(10,java.util.concurrent.TimeUnit.SECONDS);
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE store_id=10",Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM finished_products WHERE id=1",Long.class)).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM stores WHERE id=20",Long.class)).isEqualTo(1);
  }

  @Test void deletionBetweenBatchSnapshotAndItemCommitCannotCreateWarehouseRows() throws Exception {
    service.add(context(),"finished",1L);
    var itemAttempted=new java.util.concurrent.CountDownLatch(1);
    var deletionCommitted=new java.util.concurrent.CountDownLatch(1);
    var calls=new java.util.concurrent.atomic.AtomicInteger();
    org.mockito.Mockito.doAnswer(call -> {
      if (calls.incrementAndGet()==2) { itemAttempted.countDown(); await(deletionCommitted); }
      return call.callRealMethod();
    }).when(targets).lockStore(10L);
    try (var executor=Executors.newSingleThreadExecutor()) {
      var joining=executor.submit(() -> { employee(1,10); return service.join(context(),"deletion-between-items-01"); });
      try {
        await(itemAttempted);
        new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
          jdbc.queryForList("SELECT id FROM stores WHERE id=10 FOR UPDATE");
          jdbc.update("DELETE i FROM store_selection_batch_items i JOIN store_selection_batches b ON b.id=i.batch_id WHERE b.store_id=10");
          jdbc.update("DELETE FROM store_selection_batches WHERE store_id=10");
          jdbc.update("DELETE FROM store_selection_items WHERE store_id=10");
          jdbc.update("DELETE FROM stores WHERE id=10");
        });
      } finally { deletionCommitted.countDown(); }
      assertThatThrownBy(() -> joining.get(10,java.util.concurrent.TimeUnit.SECONDS))
          .isInstanceOf(java.util.concurrent.ExecutionException.class)
          .hasCauseInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_products WHERE store_id=10",Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_batch_items",Long.class)).isZero();
  }

  @Test void changedBatchSourceAfterMetadataReadIsRejectedBeforeAnyWarehouseWrite() {
    service.add(context(),"finished",1L);
    seed("finished",2,"替换商品",4,"2026-01-01 00:00:00");
    var changed=new java.util.concurrent.atomic.AtomicBoolean();
    org.mockito.Mockito.doAnswer(call -> {
      if (changed.compareAndSet(false,true)) {
        var independent=new org.springframework.transaction.support.TransactionTemplate(transactions);
        independent.setPropagationBehavior(org.springframework.transaction.TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        independent.executeWithoutResult(status -> jdbc.update("UPDATE store_selection_batch_items SET product_id=2 WHERE product_id=1"));
      }
      return call.callRealMethod();
    }).when(jdbc).queryForList(org.mockito.ArgumentMatchers.eq("SELECT id FROM finished_products WHERE id=? FOR UPDATE"),org.mockito.ArgumentMatchers.eq((Object)1L));
    var result=service.join(context(),"changed-batch-source-01");
    assertThat(changed).isTrue(); assertThat(result.successCount()).isZero(); assertThat(result.failureCount()).isEqualTo(1);
    assertThat(result.failures().getFirst().reason()).isEqualTo("选品批次内容已变化，请重新提交");
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_products",Long.class)).isZero();
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items",Long.class)).isEqualTo(1);
  }

  @Test void originalOppositeRootAndSourceOrderReallyDeadlocksInMysql() throws Exception {
    for (String type : List.of("finished","accessory")) {
      var rootHeld=new java.util.concurrent.CountDownLatch(1);
      var sourceHeld=new java.util.concurrent.CountDownLatch(1);
      try (var executor=Executors.newFixedThreadPool(2)) {
        var oldSelection=executor.submit(() -> {
          try {
            new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
              jdbc.queryForList("SELECT id FROM stores WHERE id=10 FOR UPDATE"); rootHeld.countDown(); await(sourceHeld);
              jdbc.queryForList("SELECT id FROM " + type + "_products WHERE id=1 FOR UPDATE");
            }); return false;
          } catch (org.springframework.dao.PessimisticLockingFailureException deadlock) { return true; }
        });
        var upstream=executor.submit(() -> {
          try {
            new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
              jdbc.queryForList("SELECT id FROM " + type + "_products WHERE id=1 FOR UPDATE"); sourceHeld.countDown(); await(rootHeld);
              targets.lockStore(10L);
            }); return false;
          } catch (org.springframework.dao.PessimisticLockingFailureException deadlock) { return true; }
        });
        assertThat(List.of(oldSelection.get(10,java.util.concurrent.TimeUnit.SECONDS),upstream.get(10,java.util.concurrent.TimeUnit.SECONDS)))
            .containsExactlyInAnyOrder(true,false);
      }
    }
  }

  @Test void finishedSelectionUsesSameSourceThenRootOrderAsUpstreamEditing() throws Exception {
    selectionWithUpstreamSourceAndRootLocks("finished");
  }

  @Test void accessorySelectionUsesSameSourceThenRootOrderAsUpstreamEditing() throws Exception {
    selectionWithUpstreamSourceAndRootLocks("accessory");
  }

  private void selectionWithUpstreamSourceAndRootLocks(String type) throws Exception {
    service.add(context(),type,1L);
    // Both repeated add and batch processing must release any earlier root lock before awaiting source.
    for (boolean join : List.of(false,true)) {
      var sourceHeld=new java.util.concurrent.CountDownLatch(1);
      var selectionAttempted=new java.util.concurrent.CountDownLatch(1);
      var selectedThread=new java.util.concurrent.atomic.AtomicReference<Thread>();
      String sourceSql="SELECT id FROM " + type + "_products WHERE id=? FOR UPDATE";
      org.mockito.Mockito.doAnswer(call -> {
        if (Thread.currentThread()==selectedThread.get()) { selectionAttempted.countDown(); }
        return call.callRealMethod();
      }).when(jdbc).queryForList(org.mockito.ArgumentMatchers.eq(sourceSql),org.mockito.ArgumentMatchers.eq((Object)1L));
      try (var executor=Executors.newFixedThreadPool(2)) {
        var upstream=executor.submit(() -> new org.springframework.transaction.support.TransactionTemplate(transactions).executeWithoutResult(status -> {
          jdbc.queryForList(sourceSql,1L); sourceHeld.countDown(); await(selectionAttempted);
          assertThat(targets.lockStore(10L)).isTrue();
          jdbc.update("UPDATE " + type + "_products SET name='供应链编辑后' WHERE id=1");
          if (join) {
            // Existing listing matches the reported stale-personal-list case. The batch must not duplicate it.
            jdbc.update("INSERT INTO store_"+type+"_products(store_id,"+type+"_product_id,status) VALUES(10,1,'warehouse')");
          }
        }));
        await(sourceHeld);
        var selection=executor.submit(() -> {
          employee(1,10); selectedThread.set(Thread.currentThread());
          if (join) { var result=service.join(context(),"source-root-order-"+type); assertThat(result.successCount()).isZero(); assertThat(result.failureCount()).isEqualTo(1); }
          else { service.add(context(),type,1L); }
        });
        upstream.get(10,java.util.concurrent.TimeUnit.SECONDS); selection.get(10,java.util.concurrent.TimeUnit.SECONDS);
      }
      assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE store_id=10 AND product_type=?",Long.class,type)).isEqualTo(1);
      assertThat(jdbc.queryForObject("SELECT name FROM "+type+"_products WHERE id=1",String.class)).isEqualTo("供应链编辑后");
    }
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_"+type+"_products WHERE store_id=10",Long.class)).isEqualTo(1);
  }

  private static void await(java.util.concurrent.CountDownLatch latch) {
    try { assertThat(latch.await(10,java.util.concurrent.TimeUnit.SECONDS)).isTrue(); }
    catch (InterruptedException error) { Thread.currentThread().interrupt(); throw new IllegalStateException(error); }
  }

  private StoreFinishedProductService.PoolDetail finishedDetail(Long id) {
    return new StoreFinishedProductService.PoolDetail(id,"餐桌","",10,null,List.of(),null,"","餐桌",Map.of(),List.of(),List.of(),List.of(new StoreFinishedProductService.PoolSku(1L,"白色",10,new BigDecimal("99"),new BigDecimal("20"),"single",Map.of(),null,null,null,null)),Map.of(),"门店级别");
  }
  private void seed(String type,long id,String name,long category,String time) {
    jdbc.update("INSERT INTO " + type + "_products(id,name,category_id,created_at,total_stock,source_status,status,operations_deleted) VALUES(?,?,?,?,10,'selling','selling',FALSE)",id,name,category,time);
    jdbc.update("INSERT INTO " + type + "_product_variants(id," + type + "_product_id,stock) VALUES(?,?,10)",id,id);
  }
  private String context() { return StoreSelectionCatalog.key(identity.get()); }
  private void employee(long account,long store) { identity.set(new CityPartnerStoreScope.Store(1L,store,1L,account,"员工")); }

  @Test void usesTheSameEffectiveRowsForDisplayPriceAndStock() throws Exception {
    var json = new ObjectMapper();
    var live = json.readTree("""
        {"variantLabel":"白 / 大","displayMode":"layered","stock":2,"salesAttributes":{"size":"大"}}
        """);
    var archive = json.readTree("""
        {"skuPosition":0,"dimensions":[{"key":"size","name":"尺寸","values":["小"],"valuePosition":0}],
         "variant":{"variantLabel":"白 / 小","displayMode":"layered","stock":3,"salesAttributes":{"size":"小"}}}
        """);
    when(finished.selectionCenterMetadata(anyLong(), any(), anyBoolean())).thenReturn(new StoreFinishedProductService.PoolDetail(
        1L, "餐桌", "", 2, null, List.of(), null, "", "餐桌", Map.of(), List.of(),
        List.of(new FinishedSpecDimension("size", "尺寸", List.of("大"))), List.of(), Map.of(), "门店级别"));
    when(specChanges.selectionSpecs(CatalogSpecChanges.Kind.FINISHED, List.of(1L), 1L)).thenReturn(Map.of(1L, List.of(
        new CatalogSpecChanges.SelectionSpec(1L, live, null, new BigDecimal("20")),
        new CatalogSpecChanges.SelectionSpec(2L, archive.path("variant"), archive, new BigDecimal("40")))));

    var detail = catalog.displayDetail(context(), "finished", 1L);
    var information = json.valueToTree(detail.information());
    assertThat(information.has("removedSpecs")).isFalse();
    assertThat(information.path("totalStock").asInt()).isEqualTo(5);
    assertThat(information.path("skus")).extracting(row -> row.path("skuId").asLong()).containsExactly(2L, 1L);
    assertThat(detail.product().priceMin()).isEqualByComparingTo("20");
    assertThat(detail.product().priceMax()).isEqualByComparingTo("40");
    assertThat(catalog.detail(context(), "finished", 1L).information().get("skus") instanceof List<?> skus
        ? skus.size() : -1).isEqualTo(1);
  }

  @Test void listsReadOnlyTheCardFieldsWithoutCategoryOrDetailLookups() {
    assertThat(service.add(context(), "finished", 1L)).isTrue();
    assertThat(service.add(context(), "accessory", 1L)).isTrue();
    // This test owns fresh fixture tables. Any category projection in either list now fails in SQL.
    for (String type : List.of("finished", "accessory")) {
      jdbc.execute("ALTER TABLE " + type + "_products DROP COLUMN category_id");
      assertThat(catalog.selection(context(), type, 1, 10).records()).hasSize(1);
    }
    assertThat(catalog.products(context(), "", List.of(), List.of(), null, null, 1, 20).records()).hasSize(2);
    org.mockito.Mockito.verify(finished, org.mockito.Mockito.never()).selectionCenterMetadata(anyLong(), any(), anyBoolean());
  }

  @Test void mixedCatalogSortLiteralSearchCategoriesAndScope() {
    var all = catalog.products(context(),"",List.of(),List.of(),null,null,1,20);
    assertThat(all.total()).isEqualTo(2); assertThat(all.records().getFirst().type()).isEqualTo("accessory");
    assertThat(catalog.products(context(),"1",List.of(),List.of(),null,null,1,20).total()).isZero();
    assertThat(catalog.products(context(),"%",List.of(),List.of(),null,null,1,20).total()).isZero();
    for (long category : List.of(1L,2L,3L,4L)) {
      assertThat(catalog.products(context(),"",List.of(),List.of(),"finished",category,1,20).total()).isEqualTo(1);
    }
    assertThatThrownBy(() -> catalog.products(context(),"",List.of(),List.of(),"accessory",1L,1,20)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> catalog.counts("1:20:1")).isInstanceOf(org.springframework.security.access.AccessDeniedException.class);
    assertThat(catalog.displayDetail(context(),"finished",1L).information().get("skus").toString()).doesNotContain("guidePrice");
    assertThat(service.add(context(), "finished", 1L)).isTrue();
    jdbc.update("UPDATE finished_products SET total_stock=0 WHERE id=1");
    jdbc.update("UPDATE finished_product_variants SET stock=0 WHERE id=1");
    assertThat(catalog.products(context(), "餐桌", List.of(), List.of(), null, null, 1, 20).total()).isZero();
    assertThatThrownBy(() -> catalog.displayDetail(context(), "finished", 1L))
        .hasMessage("商品当前不可用");
    var sold = catalog.selection(context(), "finished", 1, 5).records().getFirst();
    assertThat(sold.soldOut()).isTrue();
    assertThat(sold.canAdd()).isFalse();
  }

  @Test void unopenedCatalogFiguresAreNotStoreInventory() {
    for (var kind : List.of("finished", "accessory")) {
      service.add(context(), kind, 1L);
      jdbc.update("UPDATE " + kind + "_products SET inventory_opened=FALSE WHERE id=1");
      jdbc.update("UPDATE " + kind + "_product_variants SET inventory_opened=FALSE WHERE id=1");
      var item = catalog.selection(context(), kind, 1, 5).records().getFirst();
      assertThat(item.soldOut()).isTrue();
      assertThat(item.canAdd()).isFalse();
    }
    assertThat(catalog.products(context(), "", List.of(), List.of(), null, null, 1, 20).total()).isZero();
  }

  @Test void personalPersistenceOrderingRemovalAndPermissionChanges() {
    service.add(context(),"finished",1L);service.add(context(),"finished",1L);
    assertThat(catalog.counts(context()).get("finished")).isEqualTo(1);
    Long selection=catalog.selection(context(),"finished",1,5).records().getFirst().selectionId();
    employee(2,10);assertThat(catalog.counts(context()).get("finished")).isZero();
    assertThatThrownBy(() -> service.remove(context(),selection)).isInstanceOf(IllegalArgumentException.class);
    assertThat(service.add(context(),"finished",1L)).isFalse();
    assertThat(catalog.counts(context()).get("finished")).isZero();
    employee(1,10);
    when(guard.hasPermission(StoreSelectionCatalog.FINISHED_PERMISSION)).thenReturn(false);
    assertThat(catalog.products(context(),"",List.of("finished"),List.of(),null,null,1,20).records().getFirst().canAdd()).isFalse();
    var result=service.join(context(),"permission-request-001");assertThat(result.failureCount()).isEqualTo(1);
    assertThat(result.failures().getFirst().code()).isEqualTo("NO_TYPE_PERMISSION");
  }

  @Test void selectionTimeIsStableUntilRemovedAndReadded() {
    seed("finished",2,"餐椅",4,"2026-01-01 00:00:00");
    service.add(context(),"finished",1L); service.add(context(),"finished",2L);
    jdbc.update("UPDATE store_selection_items SET added_at='2020-01-01 00:00:00' WHERE product_id=1");
    jdbc.update("UPDATE store_selection_items SET added_at='2020-02-01 00:00:00' WHERE product_id=2");
    service.add(context(),"finished",1L);
    var records=catalog.selection(context(),"finished",1,5).records();
    assertThat(records).extracting(StoreSelectionCatalog.Product::id).containsExactly(2L,1L);
    service.remove(context(),records.get(1).selectionId()); service.add(context(),"finished",1L);
    assertThat(catalog.selection(context(),"finished",1,5).records().getFirst().id()).isEqualTo(1L);
    assertThatThrownBy(() -> catalog.products(context(),"",List.of(),List.of(),null,1L,1,20)).isInstanceOf(IllegalArgumentException.class);
  }

  @Test void partialFailureReplayAndRecycleCountAsAdded() {
    seed("finished",2,"餐椅",4,"2026-03-01 00:00:00");
    service.add(context(),"finished",1L);service.add(context(),"finished",2L);
    jdbc.update("UPDATE finished_products SET source_status='warehouse' WHERE id=2");
    var result=service.join(context(),"partial-request-0001");
    assertThat(result.total()).isEqualTo(2);assertThat(result.successCount()).isEqualTo(1);assertThat(result.failureCount()).isEqualTo(1);
    assertThat(result.failures().getFirst().code()).isEqualTo("SOURCE_UNAVAILABLE");
    assertThat(catalog.counts(context()).get("finished")).isEqualTo(1);
    assertThat(service.join(context(),"partial-request-0001")).isEqualTo(result);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_products",Long.class)).isEqualTo(1);
    employee(2,10);jdbc.update("UPDATE store_finished_products SET status='recycle'");
    assertThat(catalog.products(context(),"餐桌",List.of(),List.of("added"),null,null,1,20).total()).isEqualTo(1);
    assertThatThrownBy(() -> service.result(context(),result.id())).isInstanceOf(IllegalArgumentException.class);
  }

  @Test void concurrentEmployeesOnlyOneWarehouseWriteAndOtherStoreIndependent() throws Exception {
    // Historical personal entries can predate the store-wide admission check.
    jdbc.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id)"
        + " VALUES(1,10,1,'finished',1),(1,10,2,'finished',1)");
    try(var executor=Executors.newFixedThreadPool(2)) {
      var a=executor.submit(() -> {employee(1,10);return service.join(context(),"concurrent-request-a1");});
      var b=executor.submit(() -> {employee(2,10);return service.join(context(),"concurrent-request-b2");});
      var results=List.of(a.get(),b.get());assertThat(results.stream().mapToLong(StoreSelectionService.Result::successCount).sum()).isEqualTo(1);
      assertThat(results.stream().mapToLong(StoreSelectionService.Result::failureCount).sum()).isEqualTo(1);
      assertThat(results.stream().flatMap(r->r.failures().stream()).map(StoreSelectionService.Failure::reason)).containsExactly("该商品已加入门店，请勿重复添加。");
    }
    employee(1,20);service.add(context(),"finished",1L);assertThat(service.join(context(),"another-store-000001").successCount()).isEqualTo(1);
  }

  @Test void simultaneousPersonalAddsOnlyCreditOneEmployeeAndReleaseForAnother() throws Exception {
    for (String type : List.of("finished", "accessory")) {
      var ready = new java.util.concurrent.CountDownLatch(2);
      var start = new java.util.concurrent.CountDownLatch(1);
      try (var pool = Executors.newFixedThreadPool(2)) {
        var attempts = new java.util.ArrayList<java.util.concurrent.Future<Boolean>>();
        for (long account : List.of(1L, 2L)) {
          attempts.add(pool.submit(() -> {
            employee(account,10); ready.countDown(); await(start);
            return service.add(context(), type, 1L);
          }));
        }
        await(ready); start.countDown();
        boolean firstWon = attempts.get(0).get(10, java.util.concurrent.TimeUnit.SECONDS);
        assertThat(attempts.get(1).get(10, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(!firstWon);
        long winner = firstWon ? 1 : 2, colleague = firstWon ? 2 : 1;
        employee(colleague,10);
        var observed = catalog.products(context(), "", List.of(type), List.of("unadded"), null, null, 1, 20);
        assertThat(observed.total()).isEqualTo(1);
        var card = observed.records().getFirst();
        assertThat(card.selectedByName()).isEqualTo(firstWon ? "员工甲" : "员工乙");
        assertThat(card.inSelection()).isTrue();
        assertThat(card.canAdd()).isFalse();
        assertThat(card.selectionId()).isNull();
        assertThat(card.addedAt()).isNull();
        var detail = catalog.detail(context(), type, 1L).product();
        assertThat(detail.categoryId()).isEqualTo("finished".equals(type) ? 4L : 5L);
        assertThat(card.categoryId()).isNull();
        assertThat(detail).usingRecursiveComparison().ignoringFields("categoryId").isEqualTo(card);
        assertThat(catalog.counts(context()).get(type)).isZero();
        employee(winner,10);
        var mine = catalog.selection(context(),type,1,10).records().getFirst();
        assertThat(mine.selectedByName()).isNull();
        assertThat(mine.selectionId()).isNotNull();
        employee(colleague,20);
        assertThat(catalog.detail(context(),type,1L).product().inSelection()).isFalse();
        assertThat(service.add(context(),type,1L)).isTrue();
        employee(winner,10); service.remove(context(),mine.selectionId());
        employee(colleague,10);
        assertThat(service.add(context(),type,1L)).isTrue();
      }
    }
  }

  @Test void historicalCoOwnersRetainPersonalRowsAndEarliestRemainingNameWithoutMultiplyingProducts() {
    jdbc.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id,added_at)"
        + " VALUES(1,10,2,'finished',1,'2026-01-01'),(1,10,1,'finished',1,'2026-01-01')");
    employee(1,10);
    var mine = catalog.detail(context(),"finished",1L).product();
    assertThat(mine.inSelection()).isTrue();
    assertThat(mine.selectedByName()).isNull();
    assertThat(mine.selectionId()).isNotNull();
    assertThat(catalog.selection(context(),"finished",1,10).total()).isEqualTo(1);
    employee(3,10);
    var all = catalog.products(context(),"",List.of(),List.of("unadded"),null,null,1,20);
    assertThat(all.total()).isEqualTo(2);
    assertThat(all.records()).extracting(StoreSelectionCatalog.Product::type).containsExactlyInAnyOrder("finished","accessory");
    assertThat(catalog.detail(context(),"finished",1L).product().selectedByName()).isEqualTo("员工乙");
    employee(2,10); service.remove(context(),catalog.detail(context(),"finished",1L).product().selectionId());
    employee(3,10);
    assertThat(catalog.detail(context(),"finished",1L).product().selectedByName()).isEqualTo("员工甲");
    assertThat(service.add(context(),"finished",1L)).isFalse();
    assertThat(catalog.counts(context()).get("finished")).isZero();
    employee(1,10); service.remove(context(),mine.selectionId());
    employee(3,10); assertThat(service.add(context(),"finished",1L)).isTrue();
  }

  @Test void personalTypePaginationAndFullMixedSnapshotUseDifferentTotals() {
    for (long id = 2; id <= 51; id++) { seed("finished",id,"商品"+id,4,"2026-01-01 00:00:00"); }
    seed("accessory",2,"配件2",5,"2026-01-01 00:00:00");
    for (String type : List.of("finished","accessory")) {
      jdbc.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id)"
          + " SELECT 1,10,1,?,id FROM " + type + "_products", type);
    }
    assertThat(catalog.counts(context())).containsExactlyInAnyOrderEntriesOf(Map.of("finished",51L,"accessory",2L));
    for (int size : List.of(10,20,50)) {
      int pages = (51 + size - 1) / size;
      var ids = new java.util.HashSet<Long>();
      for (int page = 1; page <= pages; page++) {
        var data = catalog.selection(context(),"finished",page,size);
        assertThat(data.total()).isEqualTo(51);
        assertThat(data.records()).hasSize(Math.min(size, 51 - size * (page - 1)));
        for (var item : data.records()) { assertThat(ids.add(item.id())).isTrue(); }
      }
      assertThat(ids).hasSize(51);
    }
    var last = catalog.selection(context(),"finished",2,50).records().getFirst();
    service.remove(context(),last.selectionId());
    assertThat(catalog.selection(context(),"finished",2,50).records()).isEmpty();
    assertThat(catalog.selection(context(),"finished",1,50).records()).hasSize(50);
    assertThat(service.add(context(),"finished",last.id())).isTrue();
    jdbc.update("UPDATE accessory_products SET total_stock=0 WHERE id=2");
    jdbc.update("UPDATE accessory_product_variants SET stock=0 WHERE id=2");
    var joined = service.join(context(),"mixed-pages-request-01");
    assertThat(joined.total()).isEqualTo(53);
    assertThat(joined.successCount()).isEqualTo(52);
    assertThat(joined.failures()).extracting(StoreSelectionService.Failure::code).containsExactly("SOLD_OUT");
    assertThat(catalog.counts(context())).containsExactlyInAnyOrderEntriesOf(Map.of("finished",0L,"accessory",1L));
    employee(2,10); assertThatThrownBy(() -> service.result(context(),joined.id())).isInstanceOf(IllegalArgumentException.class);
    employee(1,20); assertThatThrownBy(() -> service.result(context(),joined.id())).isInstanceOf(IllegalArgumentException.class);
  }

  @Test void sourceFailureRollsBackOnlyThatItemAndMoreThanOneHundredNotTruncated() {
    for(long id=2;id<=102;id++){seed("finished",id,"商品",4,"2026-01-01 00:00:00");}
    for(long id=1;id<=102;id++){service.add(context(),"finished",id);}
    org.mockito.Mockito.doAnswer(i->{jdbc.update("INSERT INTO store_finished_products(store_id,finished_product_id,status) VALUES(10,2,'warehouse')");throw new IllegalArgumentException("商品当前不可用");}).when(finished).selectFromCenter(2L);
    var result=service.join(context(),"large-request-000001");assertThat(result.total()).isEqualTo(102);assertThat(result.successCount()).isEqualTo(101);assertThat(result.failureCount()).isEqualTo(1);
    assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM store_finished_products WHERE finished_product_id=2",Long.class)).isZero();
  }
}

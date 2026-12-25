package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zdm.platform.support.MySqlTestDatabase;
import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class CatalogIdMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create().withDatabaseName("catalog_id_upgrade");

  @Test void retriesWithTheSameMappingAndKeepsEachHistoricalOwner() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    config.target("176").load().migrate();
    // Verify historical store owners before the V186 reset removes those holdings.
    var flyway = config.target("184").load();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())) {
      var db = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
      long old = 98731;
      db.update("INSERT INTO stores(id,tenant_id,name,type,status) VALUES(?,1,'测试门店','cityPartner','enabled')", old);
      // Older installations may not include the independent bundle migration V175.
      db.execute("CREATE TABLE IF NOT EXISTS store_bundles(id BIGINT PRIMARY KEY,store_id BIGINT,tenant_id BIGINT,"
          + "member_signature CHAR(64) NOT NULL,active_signature CHAR(64) GENERATED ALWAYS AS (member_signature) STORED)");
      db.execute("CREATE TABLE IF NOT EXISTS store_bundle_members(bundle_id BIGINT,member_type VARCHAR(12),record_id BIGINT,"
          + "product_id BIGINT,product_name VARCHAR(255),quantity INT,position_index INT,PRIMARY KEY(bundle_id,member_type,record_id))");
      db.update("INSERT INTO store_bundles(id,store_id,tenant_id,member_signature) VALUES(?,?,1,SHA2(?,256))",
          old,old,"finished:" + old + ",service:" + old);
      db.update("INSERT INTO store_bundle_members(bundle_id,member_type,record_id,product_id,product_name,quantity,position_index)"
          + " VALUES(?,'finished',?,?,'成品',1,0),(?,'service',?,?,'服务',1,1)",old,old,old,old,old,old);
      for (String kind : java.util.List.of("finished","accessory")) {
        String parent = kind + "_product_id";
        db.update("INSERT INTO " + kind + "_products(id,name,source_status,operations_invalidated_snapshot) VALUES(?,'售完商品','warehouse',?)",
            old,"{\"id\":" + old + ",\"variants\":[{\"id\":" + old + ",\"" + (kind + "ProductId") + "\":" + old + "}]}");
        db.update("INSERT INTO " + kind + "_product_variants(id," + parent + ",variant_label,stock,cost_price) VALUES(?,?,'规格',3,19.20)",old,old);
        db.update("INSERT INTO " + kind + "_product_guide_prices(" + parent + ",sku_id,price_coefficient,cost_price,price) VALUES(?,?,1.5,10,15)",old,old);
        db.update("INSERT INTO " + kind + "_product_variants(id," + parent + ",variant_label,stock,cost_price) VALUES(?,?,'第二规格',4,30)",old+1,old);
        db.update("INSERT INTO " + kind + "_product_guide_prices(" + parent + ",sku_id,price_coefficient,cost_price,price) VALUES(?,?,1.5,30,45)",old,old+1);
        // Make the new numeric ordering the reverse of the original ordering.
        int skuType = kind.equals("finished") ? 4 : 5;
        long prefix = System.currentTimeMillis()/60000 * 10000 + skuType*1000;
        db.update("INSERT INTO catalog_id_migration(type_code,old_id,new_id,minute_source) VALUES(?,?,?,'original'),(?,?,?,'original')",
            skuType,old,prefix+999,skuType,old+1,prefix);
        db.update("INSERT INTO store_" + kind + "_products(id,tenant_id,store_id," + parent + ",selected_by_account_id,invalidated_snapshot) VALUES(?,1,?,?,1,?)",
            old,old,old,"{\"id\":" + old + ",\"productId\":" + old + ",\"skus\":[{\"skuId\":" + old + "}]}");
        db.update("INSERT INTO store_" + kind + "_sale_prices(listing_id,sku_id,price_mode,sale_price,updated_by_account_id) VALUES(?,?,'manual',39,1)",old,old);
        db.update("INSERT INTO " + kind + "_operation_logs(product_id,product_name,operation_type,operation_summary,operator_name,change_details,operated_at)"
            + " VALUES(?,'历史商品','CREATE','创建','甲',JSON_OBJECT('旧号',?),'2023-01-01'),(?,'已彻底删除','CREATE','创建','乙',JSON_OBJECT(),'2022-01-01')",
            old,old,old-1);
        db.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id) VALUES(1,?,1,?,?)", old,kind,old);
      }
      db.update("INSERT INTO store_services(id,tenant_id,store_id,name,price,created_by_account_id,creator_name,deleted_at) VALUES(?,1,?,'旧服务',20,1,'甲',NOW())",old,old);
      db.update("INSERT INTO media_assets(id,public_id,storage_key,media_type,mime_type,owner_client_code) VALUES(?,UUID(),'catalog-test','image','image/png','STORE')",old);
      db.update("INSERT INTO media_references(media_id,business_domain,business_id,field_key,owner_client_code) VALUES(?,'STORE_SERVICE_IMAGE',?,'image','STORE')",old,old);
      db.execute("ALTER TABLE accessory_operation_logs ADD CONSTRAINT catalog_cutover_test CHECK (product_id < 1000000000)");
      assertThatThrownBy(flyway::migrate).hasStackTraceContaining("catalog_cutover_test");
      var mappings = db.queryForMap("SELECT COUNT(*) n, COUNT(DISTINCT new_id) distinct_ids, SUM(applied) done FROM catalog_id_migration WHERE old_id=?",old);
      assertThat(((Number)mappings.get("n")).intValue()).isEqualTo(5);
      assertThat(((Number)mappings.get("distinct_ids")).intValue()).isEqualTo(5);
      assertThat(((Number)mappings.get("done")).intValue()).isZero();
      var stable = db.queryForList("SELECT new_id FROM catalog_id_migration WHERE old_id=? ORDER BY type_code",Long.class,old);
      assertThat(db.queryForObject("SELECT COUNT(*) FROM finished_products WHERE id=?",Integer.class,old)).isEqualTo(1);
      db.execute("ALTER TABLE accessory_operation_logs DROP CHECK catalog_cutover_test");
      flyway.repair(); // Only this disposable test schema contains the deliberately failed migration.
      flyway.migrate();
      assertThat(db.queryForList("SELECT new_id FROM catalog_id_migration WHERE old_id=? AND applied ORDER BY type_code",Long.class,old)).isEqualTo(stable);
      for (int i = 0; i < 2; i++) {
        String kind = i == 0 ? "finished" : "accessory";
        long product = stable.get(i), sku = stable.get(i+3);
        assertThat(product/1000%10).isEqualTo(i+1);
        assertThat(sku/1000%10).isEqualTo(i+4);
        assertThat(db.queryForObject("SELECT stock FROM " + kind + "_product_variants WHERE id=? AND " + kind + "_product_id=?",Integer.class,sku,product)).isEqualTo(3);
        assertThat(db.queryForObject("SELECT price FROM " + kind + "_product_guide_prices WHERE sku_id=? AND " + kind + "_product_id=?",Integer.class,sku,product)).isEqualTo(15);
        assertThat(db.queryForObject("SELECT sale_price FROM store_" + kind + "_sale_prices WHERE listing_id=? AND sku_id=?",Integer.class,old,sku)).isEqualTo(39);
        assertThat(db.queryForObject("SELECT product_id FROM store_selection_items WHERE product_type=? AND store_id=?",Long.class,kind,old)).isEqualTo(product);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM store_" + kind + "_products WHERE id=? AND " + kind + "_product_id=?"
            + " AND invalidated_snapshot->'$.id'=? AND invalidated_snapshot->'$.productId'=? AND invalidated_snapshot->'$.skus[0].skuId'=?",
            Integer.class,old,product,old,product,sku)).isEqualTo(1);
        assertThat(db.queryForObject("SELECT COUNT(*) FROM " + kind + "_operation_logs WHERE product_id=? AND operator_name='甲'"
            + " AND operated_at='2023-01-01' AND JSON_EXTRACT(change_details,'$.\"旧号\"')=?",Integer.class,product,old)).isEqualTo(1);
        assertThat(db.queryForList("SELECT variant_label FROM " + kind + "_product_variants WHERE " + kind + "_product_id=? ORDER BY sku_order,id",
            String.class,product)).containsExactly("规格","第二规格");
        db.update("UPDATE " + kind + "_product_guide_prices SET price_source='auto' WHERE " + kind + "_product_id=?",product);
        new GuidePriceConfigurationSyncService(db, org.mockito.Mockito.mock(CatalogSpecChanges.class)).sync(GuidePriceConfigurationSyncService.Commodity.valueOf(kind.toUpperCase(java.util.Locale.ROOT)),java.math.BigDecimal.valueOf(2));
        assertThat(db.queryForObject("SELECT guide_price FROM " + kind + "_products WHERE id=?",Integer.class,product)).isEqualTo(20);
        assertThat(db.queryForObject("SELECT product_id FROM " + kind + "_operation_logs WHERE product_name='已彻底删除'",Long.class)).isEqualTo(old-1);
      }
      assertThat(db.queryForObject("SELECT id FROM store_services WHERE name='旧服务' AND deleted_at IS NOT NULL",Long.class)).isEqualTo(stable.get(2));
      assertThat(db.queryForObject("SELECT media_id FROM media_references WHERE business_domain='STORE_SERVICE_IMAGE' AND business_id=?",Long.class,stable.get(2))).isEqualTo(old);
      assertThat(db.queryForObject("SELECT record_id FROM store_bundle_members WHERE member_type='finished' AND product_id=?",Long.class,stable.get(0))).isEqualTo(old);
      assertThat(db.queryForObject("SELECT record_id FROM store_bundle_members WHERE member_type='service' AND product_id=?",Long.class,stable.get(2))).isEqualTo(stable.get(2));
      assertThat(db.queryForObject("SELECT active_signature=SHA2(?,256) FROM store_bundles WHERE id=?",Boolean.class,"finished:" + old + ",service:" + stable.get(2),old)).isTrue();
      assertThat(stable.get(2)/1000%10).isEqualTo(3);
      assertThat(flyway.migrate().migrationsExecuted).isZero();
    }
  }
}

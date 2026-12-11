package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Path;
import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.springframework.jdbc.datasource.init.ScriptUtils;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class StoreProductKeyMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("store_key_migration").withUsername("test").withPassword("test");

  @Test void populatedStoreRequiresOfflineResetAndSharedDataSurvivesTheCutover() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    config.target("184").load().migrate();
    var migration = new ClassPathResource("db/migration/V186__use_store_catalog_product_keys.sql");
    try (var conn = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())) {
      var db = new JdbcTemplate(new SingleConnectionDataSource(conn, true));
      db.update("INSERT INTO store_selection_items(tenant_id,store_id,account_id,product_type,product_id) VALUES(1,7,1,'finished',77)");
      db.update("INSERT INTO catalog_spec_tasks(product_kind,product_id,listing_id,sku_id,task_state,store_id,tenant_id) VALUES('finished',77,0,88,'pricing',NULL,NULL),('finished',77,12,88,'pricing',7,1)");
      db.update("INSERT INTO product_state_activity(kind,business_client_code,record_id,state) VALUES ('finished','admin',77,'warehouse'),('store-finished','store',12,'warehouse')");
      assertThatThrownBy(() -> ScriptUtils.executeSqlScript(conn, migration))
          .hasRootCauseMessage("Check constraint 'require_explicit_store_product_reset' is violated.");
      assertThat(db.queryForObject("SELECT COUNT(*) FROM store_selection_items WHERE product_id=77", Integer.class)).isOne();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='store_finished_products' AND column_name='id'",Integer.class)).isOne();
    }
    try (var conn = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())) {
      var db = new JdbcTemplate(new SingleConnectionDataSource(conn, true));
      db.execute("SET @reset_store_product_database=DATABASE()");
      var reset = new FileSystemResource(Path.of(System.getProperty("basedir", "."), "audit", "reset-store-product-data.sql"));
      ScriptUtils.executeSqlScript(conn, reset);
      ScriptUtils.executeSqlScript(conn, migration);
      assertThat(db.queryForObject("SELECT COUNT(*) FROM store_selection_items",Integer.class)).isZero();
      assertThat(db.queryForList("SELECT store_id FROM catalog_spec_tasks WHERE product_kind='finished' AND product_id=77 AND sku_id=88",Long.class)).containsExactly(0L);
      assertThat(db.queryForList("SELECT kind FROM product_state_activity WHERE record_id IN (12,77) AND kind IN ('finished','store-finished') AND business_client_code IN ('admin','store')",String.class)).containsExactly("finished");
      assertThat(db.queryForList("SELECT column_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='store_finished_products' AND index_name='PRIMARY' ORDER BY seq_in_index",String.class)).containsExactly("store_id","finished_product_id");
      assertThat(db.queryForObject("""
          SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
          AND table_name IN ('store_finished_products','store_accessory_products') AND column_name='created_at'
          AND column_type='datetime(6)' AND LOWER(column_default)='current_timestamp(6)' AND is_nullable='NO'
          """, Integer.class)).isEqualTo(2);
      assertThatThrownBy(() -> ScriptUtils.executeSqlScript(conn, reset)).hasRootCauseMessage("Check constraint 'store_product_reset_guard_chk_1' is violated.");
    }
  }
}

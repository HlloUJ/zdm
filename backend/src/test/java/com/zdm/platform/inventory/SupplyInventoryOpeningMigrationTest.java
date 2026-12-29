package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import com.zdm.platform.support.MySqlTestDatabase;
import java.sql.DriverManager;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class SupplyInventoryOpeningMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create()
      .withDatabaseName("inventory_opening").withUsername("test").withPassword("test");

  @Test void legacyFiguresAreRetainedButNeverReceived() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    config.target("202").load().migrate();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())) {
      var db = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
      var kinds = List.of("finished", "accessory");
      for (var kind : kinds) {
        db.update("INSERT INTO " + kind + "_products(id,name,sku,source_status,status,created_by_account_id,total_stock)"
            + " VALUES(98000,'原商品','old-98000','selling','selling',1,20)");
        db.update("INSERT INTO " + kind + "_product_variants(id," + kind + "_product_id,variant_label,stock)"
            + " VALUES(98001,98000,'原规格',20)");
      }
      config.target("203").load().migrate();
      for (var kind : kinds) {
        var row = db.queryForMap(StoreSupply.projection(kind) + " WHERE p.id=98000");
        assertThat(row.get("total_stock")).isEqualTo(20);
        assertThat(SupplyAvailability.total(row)).isEqualTo(0);
        assertThat(StoreSupply.listed(row)).isFalse();
        assertThat(db.queryForObject("SELECT stock FROM " + kind + "_product_variants"
            + " WHERE id=98001 AND inventory_opened=FALSE", Integer.class)).isEqualTo(20);
        assertThat(db.queryForObject("SELECT quantity FROM supply_inventory_opening_archive"
            + " WHERE product_kind=? AND product_id=98000 AND sku_id=98001", Integer.class, kind)).isEqualTo(20);
      }
      assertThat(db.queryForObject("SELECT COUNT(*) FROM supply_inventory_balances", Integer.class)).isZero();
      assertThat(db.queryForObject("SELECT COUNT(*) FROM supply_inventory_changes", Integer.class)).isZero();
    }
  }
}

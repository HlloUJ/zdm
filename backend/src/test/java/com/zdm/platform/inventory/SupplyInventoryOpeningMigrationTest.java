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

      // Equal timestamps and notes do not prove two historical receipts belong together.
      db.update("""
          INSERT INTO supply_inventory_balances(id,product_kind,sku_id,site_ref,site_name,place,custodian,
            site_address,contact_name,contact_phone,provider_ref,provider_name,quantity) VALUES
          (1,'finished',98001,'warehouse:1','南仓','装点猫仓库','','南区','','','','',10),
          (2,'finished',98001,'warehouse:1','南仓','装点猫仓库','','南区','','','supplier:1','工厂',10)
          """);
      db.update("""
          INSERT INTO supply_inventory_changes(product_kind,sku_id,balance_id,action,provider_name,site_name,
            site_before,site_after,note,operator_account_id,operator_name,operated_at) VALUES
          ('finished',98001,1,'入库','','南仓',0,10,'入库',1,'员工','2026-01-01 10:00:00'),
          ('finished',98001,2,'入库','工厂','南仓',10,20,'入库',1,'员工','2026-01-01 10:00:00')
          """);
      config.target("204").load().migrate();
      assertThat(db.queryForList("""
          SELECT site_after FROM supply_inventory_changes
          WHERE receipt_purchased_quantity IS NULL AND receipt_purchased_balance_id IS NULL ORDER BY id
          """, Integer.class)).containsExactly(10,20);
    }
  }
}

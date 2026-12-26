package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.DriverManager;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class ProductSupplierDetachmentMigrationTest {
  @Container static final MySQLContainer<?> MYSQL =
      com.zdm.platform.support.MySqlTestDatabase.create().withDatabaseName("product_detachment");

  @Test void onlyTheThreeProductLinksAreRemoved() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    var previous = Arrays.stream(config.load().info().pending())
        .map(migration -> migration.getVersion())
        .filter(version -> version != null && version.compareTo(org.flywaydb.core.api.MigrationVersion.fromVersion("199")) < 0)
        .max(java.util.Comparator.naturalOrder()).orElseThrow();
    config.target(previous).load().migrate();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
         var sql = connection.createStatement()) {
      sql.executeUpdate("INSERT INTO suppliers(id,name,owner_scope,owner_id) VALUES (98915,'原始货源','platform',0)");
      sql.executeUpdate("INSERT INTO supplier_supply_type_links(supplier_id,supply_type_id) VALUES (98915,1)");
      for (String table : List.of("finished_products", "accessory_products")) {
        sql.executeUpdate("INSERT INTO " + table + "(id,name,total_stock,guide_price,status,supplier_id) VALUES "
            + "(98915,'已有库存',7,165.20,'selling',98915),(98916,'无关联库存',0,6.30,'warehouse',NULL)");
      }
      sql.executeUpdate("""
          INSERT INTO slab_inventory(id,name,serial_no,warehouse,stock,publisher_type,status,supplier_id)
          VALUES (98915,'旧板','P-98915','一号仓',1,'平台发布','warehouse',98915),
                 (98916,'历史板','P-98916','二号仓',0,'接口获取','soldOut',NULL)
          """);
      sql.executeUpdate("""
          INSERT INTO finished_operation_logs(product_id,product_name,business_client_code,operation_type,
            operation_summary,change_details,operator_name,operated_at)
          VALUES (98915,'已有库存','supply-chain','CREATE','发布',JSON_OBJECT('供应商','原始货源'),'原经办人',NOW())
          """);
      var before = retainedValues(sql);
      var migration = config.target("199").load();
      assertThat(migration.migrate().migrationsExecuted).isOne();
      assertThat(retainedValues(sql)).isEqualTo(before);
      try (var columns = sql.executeQuery("""
          SELECT table_name FROM information_schema.columns WHERE table_schema=DATABASE()
            AND table_name IN ('finished_products','accessory_products','slab_inventory') AND column_name='supplier_id'
          """)) {
        assertThat(columns.next()).isFalse();
      }
      assertThat(migration.migrate().migrationsExecuted).isZero();
      assertThat(retainedValues(sql)).isEqualTo(before);
    }
  }

  private List<List<String>> retainedValues(Statement sql) throws Exception {
    var rows = new ArrayList<List<String>>();
    for (String query : List.of(
        "SELECT id,name,total_stock,guide_price,status,updated_at FROM finished_products ORDER BY id",
        "SELECT id,name,total_stock,guide_price,status,updated_at FROM accessory_products ORDER BY id",
        "SELECT id,name,serial_no,warehouse,stock,publisher_type,status,updated_at FROM slab_inventory ORDER BY id",
        "SELECT * FROM suppliers ORDER BY id",
        "SELECT * FROM supplier_supply_type_links ORDER BY supplier_id,supply_type_id",
        "SELECT * FROM finished_operation_logs ORDER BY id")) {
      try (var result = sql.executeQuery(query)) {
        int width = result.getMetaData().getColumnCount();
        while (result.next()) {
          var row = new String[width];
          for (int i = 0; i < width; i++) row[i] = result.getString(i + 1);
          rows.add(Arrays.asList(row));
        }
      }
    }
    return rows;
  }
}

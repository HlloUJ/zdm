package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import java.sql.DriverManager;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class SlabGuidePriceSourceMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("slab_source_migration").withUsername("test").withPassword("test");

  @Test void historicalGuidePricesRemainManualEvenIfTheyMatchSettings() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    config.target("187").load().migrate();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
         var statement = connection.createStatement()) {
      statement.executeUpdate("INSERT INTO slab_guide_price_settings(id,price_coefficient) VALUES(1,2) ON DUPLICATE KEY UPDATE price_coefficient=2");
      statement.executeUpdate("""
          INSERT INTO slab_inventory(id,name,serial_no,stock,cost_price,guide_price_coefficient,guide_price) VALUES
          (998901,'历史','legacy-07',1,450,6,2700),(998902,'相同','legacy-08',1,450,2,900)
          """);
      config.target("189").load().migrate();
      try (var rows = statement.executeQuery("""
          SELECT guide_price_source,guide_price_coefficient,guide_price FROM slab_inventory
          WHERE id IN (998901,998902) ORDER BY id
          """)) {
        for (var ratio : new int[]{6, 2}) {
          assertThat(rows.next()).isTrue();
          assertThat(rows.getString("guide_price_source")).isEqualTo("manual");
          assertThat(rows.getBigDecimal("guide_price_coefficient")).isEqualByComparingTo(String.valueOf(ratio));
          assertThat(rows.getBigDecimal("guide_price")).isEqualByComparingTo(String.valueOf(450 * ratio));
        }
      }
    }
  }
}

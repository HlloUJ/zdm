package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.DriverManager;
import java.sql.Statement;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class IndependentProductStatesMigrationTest {
  @Container static final MySQLContainer<?> MYSQL =
      com.zdm.platform.support.MySqlTestDatabase.create().withDatabaseName("independent_states");

  @Test void upgradeKeepsHeldListingsAndManualPricesWithoutReplayingHistory() throws Exception {
    var configuration = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    configuration.target("179").load().migrate();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
         var sql = connection.createStatement()) {
      sql.executeUpdate("INSERT INTO stores(id,tenant_id,name,type,status) VALUES (981901,1,'迁移门店','cityPartner','enabled')");
      sql.executeUpdate("""
          INSERT INTO finished_products(id,name,status,source_status,total_stock,operations_deleted,
            operations_invalidated_at,operations_invalidated_snapshot)
          VALUES (981901,'仍持有','warehouse','soldOut',0,TRUE,NOW(),JSON_OBJECT('id',981901,
            'guidePrices',JSON_ARRAY(JSON_OBJECT('skuId',981911,'priceCoefficient',2,'costPrice',20,'price',40,'priceSource','manual')))),
            (981902,'已解绑','warehouse','soldOut',0,TRUE,NULL,NULL)
          """);
      sql.executeUpdate("INSERT INTO finished_product_variants(id,finished_product_id,variant_label,stock,cost_price) VALUES (981911,981901,'原规格',0,20)");
      sql.executeUpdate("INSERT INTO store_finished_products(id,tenant_id,store_id,finished_product_id,status,selected_by_account_id) VALUES (981921,1,981901,981901,'selling',1)");
      sql.executeUpdate("INSERT INTO store_finished_sale_prices(listing_id,sku_id,sale_price,price_mode,sale_coefficient,updated_by_account_id) VALUES (981921,981911,115,'manual',1.15,1)");
      sql.executeUpdate("""
          INSERT INTO finished_operation_logs(product_id,product_name,business_client_code,operation_type,operation_summary,before_status,after_status,change_details,operator_name,operated_at)
          VALUES (981901,'仍持有','supply-chain','UPDATE','统一售完','selling','soldOut',JSON_OBJECT(),'原操作人','2026-10-20'),
                 (981902,'已解绑','supply-chain','UPDATE','上次售完','selling','soldOut',JSON_OBJECT(),'原操作人','2026-10-20'),
                 (981902,'已解绑','supply-chain','UPDATE','本次售完',NULL,'soldOut',JSON_OBJECT(),'原操作人','2026-11-20')
          """);
      var before = readReport(sql, "src/test/resources/audit/v180-product-state-reconciliation.sql");
      // This historical report reconciles holdings and prices before the explicit V186 reset.
      var historical = configuration.target("184").load();
      assertThat(historical.migrate().migrationsExecuted).isPositive();
      var after = readReport(sql, "src/test/resources/audit/v180-product-state-reconciliation.sql");
      // The bundle memberships, original media references and historical log counts must match exactly.
      assertThat(after.subList(2, 5)).isEqualTo(before.subList(2, 5));
      var gaps = readReport(sql, "audit/product-state-migration-audit.sql");
      assertThat(gaps.getFirst().stream().flatMap(java.util.Collection::stream)).contains("售完前来源状态无可验证记录");
      assertThat(historical.migrate().migrationsExecuted).isZero();
      assertThat(readReport(sql, "src/test/resources/audit/v180-product-state-reconciliation.sql")).isEqualTo(after);
      assertThat(value(sql, "SELECT CONCAT(source_status,':',sold_out_supply_state,':',operations_received) FROM finished_products WHERE id=981901")).isEqualTo("selling:selling:1");
      assertThat(value(sql, "SELECT sold_out_supply_state FROM finished_products WHERE id=981902")).isNull();
      assertThat(value(sql, "SELECT operations_received FROM finished_products WHERE id=981902")).isEqualTo("0");
      assertThat(value(sql, "SELECT COUNT(*) FROM store_finished_products WHERE store_id=981901")).isEqualTo("1");
      assertThat(value(sql, "SELECT CONCAT(price_mode,':',sale_price) FROM store_finished_sale_prices WHERE listing_id=981921 AND sku_id=981911")).isEqualTo("manual:115.00");
      assertThat(value(sql, "SELECT CONCAT(price_source,':',price) FROM finished_product_guide_prices WHERE finished_product_id=981901 AND sku_id=981911")).isEqualTo("manual:40.00");
      assertThat(value(sql, "SELECT COUNT(*) FROM finished_operation_logs WHERE product_id IN (981901,981902)")).isEqualTo("3");
    }
  }

  private static java.util.List<java.util.List<java.util.List<String>>> readReport(Statement sql, String file) throws Exception {
    var statements = java.nio.file.Files.readAllLines(java.nio.file.Path.of(file)).stream()
        .filter(line -> !line.stripLeading().startsWith("--")).collect(java.util.stream.Collectors.joining("\n"));
    var results = new java.util.ArrayList<java.util.List<java.util.List<String>>>();
    for (String statement : statements.split(";")) {
      if (statement.isBlank() || !sql.execute(statement)) { continue; }
      var data = new java.util.ArrayList<java.util.List<String>>();
      try (var rows = sql.getResultSet()) {
        while (rows.next()) {
          var values = new java.util.ArrayList<String>();
          for (int column = 1; column <= rows.getMetaData().getColumnCount(); column++) { values.add(rows.getString(column)); }
          data.add(values);
        }
      }
      results.add(data);
    }
    return results;
  }

  private static String value(Statement sql, String query) throws Exception {
    try (var rows = sql.executeQuery(query)) {
      assertThat(rows.next()).isTrue();
      return rows.getString(1);
    }
  }
}

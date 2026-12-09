package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import db.migration.V184__backfill_catalog_spec_groups;
import java.sql.DriverManager;
import java.util.List;
import java.util.Map;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class CatalogSpecGroupMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = com.zdm.platform.support.MySqlTestDatabase.create()
      .withDatabaseName("catalog_group_migration").withUsername("test").withPassword("test");

  @Test void oldAndRecreatedGroupRemainSeparateUsingOriginalRemovalLog() throws Exception {
    var config = Flyway.configure().dataSource(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword());
    config.target("182").load().migrate();
    try (var connection = DriverManager.getConnection(MYSQL.getJdbcUrl(), MYSQL.getUsername(), MYSQL.getPassword())) {
      var db = new JdbcTemplate(new SingleConnectionDataSource(connection, true));
      var json = new ObjectMapper();
      List<String> kinds = List.of("finished", "accessory");
      var old = variant(json, 77101L, "选项2", "10061");
      var peer = variant(json, 77102L, "选项1", "10061");
      var oldSibling = variant(json, 77103L, "选项2", "10062");
      var removalLog = json.valueToTree(Map.of("销售规格", Map.of(
          "before", List.of(old, peer, oldSibling),
          "after", List.of(old.deepCopy().put("specRemoval", "handled"), peer, oldSibling.deepCopy().put("specRemoval", "handled")))));
      var productDimensions = json.readTree("""
          [{"key":"color","name":"颜色","values":["选项1","选项2"]},
           {"key":"size","name":"尺寸","values":["10061","10062"]}]
          """);
      for (String kind : kinds) {
        db.update("INSERT INTO " + kind + "_products(id,name,sku,spec_dimensions) VALUES(77100,'同名测试','group-history',?)",
            productDimensions.toString());
        for (var row : List.of(old, peer, oldSibling, variant(json, 77104L, "选项2", "10061"), variant(json, 77105L, "选项2", "10062"))) {
          long id = row.path("skuId").asLong();
          var attrs = row.path("salesAttributes");
          boolean deleted = id == 77101 || id == 77103;
          var dimensions = json.valueToTree(List.of(
              Map.of("key", "color", "values", List.of(attrs.path("color").asText())),
              Map.of("key", "size", "values", List.of(attrs.path("size").asText()))));
          var archive = json.valueToTree(Map.of("variant", row, "dimensions", dimensions,
              "peerSkuIds", id == 77101 ? List.of(77102L) : List.of()));
          db.update("INSERT INTO " + kind + "_product_variants(id," + kind + "_product_id,variant_label,display_mode,"
              + "sales_attributes,stock,cost_price,sku_order,spec_deleted,deleted_snapshot,updated_at)"
              + " VALUES(?,77100,?,'layered',?,2,30,?,?,?,'2026-12-09 11:00:12')",
              id, row.path("variantLabel").asText(), attrs.toString(), id - 77100, deleted, deleted ? archive.toString() : null);
        }
        db.update("INSERT INTO " + kind + "_operation_logs(product_id,product_name,operation_type,operation_summary,"
            + "change_details,operator_name,operated_at,business_client_code)"
            + " VALUES(77100,'同名测试','UPDATE','删除原组',?,'测试','2026-12-09 03:00:12','supply-chain')",
            removalLog.toString());
        db.update("""
            INSERT INTO catalog_spec_tasks(product_kind,product_id,listing_id,sku_id,task_state,snapshot,handled)
            VALUES(?,77100,0,77101,'removed',?,TRUE)
            """, kind, old.toString());
      }
      var original = kinds.stream().map(kind -> rows(db, kind)).toList();
      var logsBefore = kinds.stream().map(kind -> log(db, kind)).toList();
      var tasks = db.queryForList("SELECT product_kind,listing_id,sku_id,snapshot,handled FROM catalog_spec_tasks ORDER BY product_kind");

      config.target("184").load().migrate();

      for (String kind : kinds) {
        assertThat(group(db, kind, 77101L, "color")).isNotEmpty()
            .isEqualTo(group(db, kind, 77103L, "color")).isNotEqualTo(group(db, kind, 77104L, "color"));
        assertThat(group(db, kind, 77104L, "color")).isEqualTo(group(db, kind, 77105L, "color"));
        assertThat(group(db, kind, 77101L, "size")).isEqualTo(group(db, kind, 77102L, "size"));
        assertThat(group(db, kind, 77103L, "size")).isNotEqualTo(group(db, kind, 77105L, "size"));
      }
      assertThat(kinds.stream().map(kind -> log(db, kind)).toList()).isEqualTo(logsBefore);
      assertThat(kinds.stream().map(kind -> rows(db, kind)).toList()).isEqualTo(original);
      assertThat(db.queryForList("SELECT product_kind,listing_id,sku_id,snapshot,handled FROM catalog_spec_tasks ORDER BY product_kind"))
          .isEqualTo(tasks);
      var newGroups = kinds.stream().map(kind -> group(db, kind, 77104L, "color")).toList();
      V184__backfill_catalog_spec_groups.backfill(db);
      assertThat(kinds.stream().map(kind -> group(db, kind, 77104L, "color")).toList()).isEqualTo(newGroups);
    }
  }

  private static List<Map<String, Object>> rows(JdbcTemplate db, String kind) {
    return db.queryForList("SELECT id,stock,cost_price,deleted_snapshot,updated_at FROM " + kind + "_product_variants ORDER BY id");
  }

  private static String log(JdbcTemplate db, String kind) {
    return db.queryForObject("SELECT change_details FROM " + kind + "_operation_logs WHERE product_id=77100", String.class);
  }

  private static String group(JdbcTemplate db, String kind, long sku, String dimension) {
    return db.queryForObject("SELECT JSON_UNQUOTE(JSON_EXTRACT(spec_group_ids,?)) FROM " + kind + "_product_variants WHERE id=?",
        String.class, "$." + dimension, sku);
  }

  private static com.fasterxml.jackson.databind.node.ObjectNode variant(ObjectMapper json, long id, String color, String size) {
    var row = json.createObjectNode().put("skuId", id).put("variantLabel", color + " / " + size).put("displayMode", "layered");
    row.putObject("salesAttributes").put("color", color).put("size", size);
    return row;
  }
}

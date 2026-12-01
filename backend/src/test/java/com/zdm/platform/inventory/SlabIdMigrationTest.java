package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zdm.platform.support.MySqlTestDatabase;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.MySQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class SlabIdMigrationTest {
  @Container static final MySQLContainer<?> MYSQL = MySqlTestDatabase.create().withDatabaseName("slab_cutover");

  @Test void retriesWithoutRenumberingAndPreservesHistoricalOwnership() {
    var source = new DriverManagerDataSource(MYSQL.getJdbcUrl(),MYSQL.getUsername(),MYSQL.getPassword());
    var db = new JdbcTemplate(source);
    Flyway.configure().dataSource(source).target("178").load().migrate();
    var flyway = Flyway.configure().dataSource(source).load();
    long old = 987321;
    db.update("INSERT INTO slab_inventory(id,name,serial_no,status,operations_invalidated_snapshot,created_at)"
        + " VALUES(?,'旧大板','HAND-7','warehouse',?, '2024-04-05 06:07:00')", old,
        "{\"id\":987321,\"markupPrices\":[{\"id\":42,\"slabId\":\"0987321\",\"price\":12.75}]}");
    db.update("INSERT INTO product_state_activity(kind,business_client_code,record_id,state)"
        + " VALUES('slab','admin',?,'warehouse'),('finished','admin',?,'warehouse'),('slab','admin',?,'purged')",old,old,old-1);
    db.update("INSERT INTO slab_off_shelf_records(slab_id,standard_reason,off_shelved_at,off_shelved_by_name)"
        + " VALUES(?,'历史记录',NOW(),'甲')",old);
    db.execute("ALTER TABLE slab_off_shelf_records ADD CONSTRAINT simulated_slab_failure CHECK(slab_id<1000000000)");
    assertThatThrownBy(flyway::migrate).hasStackTraceContaining("simulated_slab_failure");
    long id = db.queryForObject("SELECT new_id FROM slab_id_migration WHERE old_id=? AND NOT applied", Long.class,old);
    assertThat(db.queryForObject("SELECT id FROM slab_inventory WHERE serial_no='HAND-7'", Long.class)).isEqualTo(old);
    db.execute("ALTER TABLE slab_off_shelf_records DROP CHECK simulated_slab_failure");
    flyway.repair();
    flyway.migrate();
    assertThat(id/1000%10).isEqualTo(6);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM slab_inventory WHERE id=? AND serial_no='HAND-7'"
        + " AND id DIV 10000=FLOOR(UNIX_TIMESTAMP(created_at)/60)"
        + " AND operations_invalidated_snapshot->>'$.id'=CAST(id AS CHAR)"
        + " AND JSON_TYPE(operations_invalidated_snapshot->'$.markupPrices[0].slabId')='STRING'"
        + " AND operations_invalidated_snapshot->>'$.markupPrices[0].slabId'=CAST(id AS CHAR)"
        + " AND operations_invalidated_snapshot->'$.markupPrices[0].id'=42",Integer.class,id)).isEqualTo(1);
    assertThat(db.queryForObject("SELECT COUNT(*) FROM product_state_activity WHERE (kind='slab' AND record_id IN (?,?))"
        + " OR (kind='finished' AND record_id=?)",Integer.class,id,old-1,old)).isEqualTo(3);
    assertThat(db.queryForObject("SELECT slab_id FROM slab_off_shelf_records WHERE standard_reason='历史记录'",Long.class)).isEqualTo(id);
    assertThat(flyway.migrate().migrationsExecuted).isZero();
  }
}

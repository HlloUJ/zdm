package com.zdm.platform.storeexit;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.CurrentIdentityProvider;
import com.zdm.platform.security.DataScope;
import java.util.ArrayList;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Follow up only the current operator's direct store deletions, never a tenant-wide purge. */
@Service
public class StoreExitFollowupService {
  public record Notice(String operationId, long storeId, String storeName, String cleanupStatus) {}
  private final JdbcTemplate jdbc;
  private final CurrentIdentityProvider identities;
  private final StoreExitCoordinator exits;
  private final StoreExitRecoveryState recovery;

  public StoreExitFollowupService(JdbcTemplate jdbc, CurrentIdentityProvider identities,
      StoreExitCoordinator exits, StoreExitRecoveryState recovery) {
    this.jdbc = jdbc;
    this.identities = identities;
    this.exits = exits;
    this.recovery = recovery;
  }

  // Older receipts predate the origin flag. Do not infer a direct deletion for a missing tenant.
  private static final String OWN = """
      FROM store_exit_operations o
      WHERE o.operator_account_id=? AND o.operator_identity=?
        AND (? OR o.store_created_by_account_id=?)
        AND o.rule_version=? AND o.status IN ('DB_COMMITTED','COMPLETE')
        AND JSON_EXTRACT(o.result_json,'$.verified')=true
        AND (JSON_EXTRACT(o.result_json,'$.tenantExit')=false
          OR (JSON_EXTRACT(o.result_json,'$.tenantExit') IS NULL AND EXISTS(
            SELECT 1 FROM tenants t WHERE t.id=o.tenant_id)))
        AND NOT EXISTS (SELECT 1 FROM stores s WHERE s.id=o.store_id)
      """;

  private static final String UNREAD = """
      AND NOT EXISTS (SELECT 1 FROM store_exit_events e WHERE e.operation_id=o.operation_id
        AND e.reason_code='ATTENTION_SEEN' AND NOT EXISTS (
          SELECT 1 FROM store_exit_events r WHERE r.operation_id=e.operation_id
          AND r.id>e.id AND r.reason_code='MANUAL_RETRY'))
      """;

  private String identity(CurrentIdentity actor) {
    return actor.clientCode() + ":" + actor.identityId();
  }

  @Transactional(readOnly = true)
  public List<Notice> outstanding() {
    var actor = identities.require();
    // A media job can fail even after the original handoff was marked complete.
    var rows = jdbc.queryForList("""
        SELECT o.operation_id,o.store_id,o.store_name,
          IF(o.status='DB_COMMITTED' OR EXISTS (
            SELECT 1 FROM store_exit_tasks t JOIN media_cleanup_tasks m ON m.media_id=t.media_id
            WHERE t.operation_id=o.operation_id AND t.media_id>0 AND t.status='complete'
              AND m.status IN ('pending','processing','failed')),1,0) AS active_task
        """ + OWN + UNREAD + " ORDER BY o.created_at,o.operation_id",
        actor.accountId(), identity(actor), DataScope.isAll(actor), actor.accountId(), StoreExitCoordinator.RULE_VERSION);
    List<Notice> notices = new ArrayList<>();
    for (var row : rows) {
      long storeId = ((Number) row.get("store_id")).longValue();
      if (((Number) row.get("active_task")).intValue() == 0 && !recovery.resultRequiresAttention(storeId)) continue;
      var result = exits.result(storeId);
      if (!"COMPLETE".equals(result.cleanupStatus()) && result.operationId().equals(row.get("operation_id"))) {
        notices.add(new Notice(result.operationId(), storeId, (String) row.get("store_name"), result.cleanupStatus()));
      }
    }
    return notices;
  }

  /** Dismissing a visible warning only records receipt. Never retry or finish a cleanup task here. */
  @Transactional
  public boolean acknowledge(long storeId, String operationId) {
    var actor = identities.require();
    var tenantIds = jdbc.queryForList("SELECT o.tenant_id " + OWN
        + " AND o.store_id=? AND o.operation_id=? FOR UPDATE", Long.class,
        actor.accountId(), identity(actor), DataScope.isAll(actor), actor.accountId(),
        StoreExitCoordinator.RULE_VERSION, storeId, operationId);
    if (tenantIds.isEmpty()) return false;
    var result = exits.result(storeId);
    if (!operationId.equals(result.operationId()) || !"ATTENTION".equals(result.cleanupStatus())) return false;
    var unread = jdbc.queryForList("SELECT o.store_id FROM store_exit_operations o WHERE o.operation_id=? "
        + UNREAD, Long.class, operationId);
    if (!unread.isEmpty()) {
      jdbc.update("""
          INSERT INTO store_exit_events(operation_id,store_id,tenant_id,operator_account_id,result,reason_code)
          VALUES (?,?,?,?,'ATTENTION','ATTENTION_SEEN')
          """, operationId, storeId, tenantIds.getFirst(), actor.accountId());
    }
    return true;
  }
}

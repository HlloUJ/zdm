package com.zdm.platform.storeexit;

import com.zdm.platform.media.MediaCleanupService;
import com.zdm.platform.media.MediaCleanupWorker;
import org.springframework.scheduling.annotation.Async;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Component
public class StoreExitTaskWorker {
  private static final org.slf4j.Logger LOG = org.slf4j.LoggerFactory.getLogger(StoreExitTaskWorker.class);
  private final MediaCleanupWorker mediaWorker;
  private final JdbcTemplate jdbc;
  private final MediaCleanupService cleanup;
  private final StoreExitJournal journal;
  private final StoreExitMediaFollowup mediaFollowup;
  private final TransactionTemplate transactions;
  private final int maxAttempts;

  public StoreExitTaskWorker(JdbcTemplate jdbc, MediaCleanupService cleanup, StoreExitJournal journal,
      StoreExitMediaFollowup mediaFollowup, PlatformTransactionManager manager, MediaCleanupWorker mediaWorker,
      @org.springframework.beans.factory.annotation.Value("${zdm.store-exit.max-attempts:5}") int maxAttempts) {
    this.jdbc = jdbc; this.cleanup = cleanup; this.journal = journal;
    this.mediaWorker = mediaWorker;
    this.mediaFollowup = mediaFollowup;
    transactions = new TransactionTemplate(manager);
    this.maxAttempts = Math.max(1, maxAttempts);
  }

  @Scheduled(fixedDelayString = "${zdm.store-exit.retry-delay-ms:60000}")
  public void run() {
    List<Long> ids = jdbc.queryForList("""
        SELECT id FROM store_exit_tasks WHERE status IN ('pending','failed')
        AND attempts<? AND next_attempt_at<=CURRENT_TIMESTAMP(6) ORDER BY id LIMIT 100
        """, Long.class, maxAttempts);
    for (Long id : ids) process(id);
    for (var row : jdbc.queryForList("SELECT operation_id,store_id FROM store_exit_operations WHERE status='DB_COMMITTED'")) {
      completeIfReady((String) row.get("operation_id"), ((Number) row.get("store_id")).longValue());
    }
  }

  // Called only after the deleting transaction returned. A duplicate request cannot
  // bring forward a scheduled retry or reset a blocked handoff.
  public void finishReceipt(StoreExitResult deletion) {
    for (Long id : freshTasks(deletion.operationId(), false)) process(id);
    completeIfReady(deletion.operationId(), deletion.storeId());
  }

  @Async
  public void finishMedia(StoreExitResult deletion) {
    for (Long id : freshTasks(deletion.operationId(), true)) {
      Long job = process(id);
      // Dispatch only new jobs after their handoff has committed. Existing jobs
      // remain owned by the media lifecycle and keep their own retry deadlines.
      if (job != null) mediaWorker.process(job);
    }
    completeIfReady(deletion.operationId(), deletion.storeId());
  }

  private List<Long> freshTasks(String operationId, boolean media) {
    return jdbc.queryForList("""
        SELECT id FROM store_exit_tasks WHERE operation_id=? AND (media_id>0)=?
        AND status='pending' AND attempts=0 AND next_attempt_at<=CURRENT_TIMESTAMP(6) ORDER BY id
        """, Long.class, operationId, media);
  }

  private Long process(Long id) {
    try {
      return transactions.execute(status -> {
        var rows = jdbc.queryForList("""
            SELECT operation_id,media_id FROM store_exit_tasks WHERE id=? AND status IN ('pending','failed')
            AND attempts<? AND next_attempt_at<=CURRENT_TIMESTAMP(6) FOR UPDATE
            """, id, maxAttempts);
        if (rows.isEmpty()) return null;
        long mediaId = ((Number) rows.getFirst().get("media_id")).longValue();
        Long job = null;
        if (mediaId == 0) {
          var operation = jdbc.queryForMap("SELECT * FROM store_exit_operations WHERE operation_id=?", rows.getFirst().get("operation_id"));
          journal.committed(operation);
        } else {
          job = cleanup.enqueue(mediaId, "realtime", "门店退出引用释放后交由媒体生命周期处理", false);
        }
        jdbc.update("UPDATE store_exit_tasks SET status='complete',last_error_code=NULL WHERE id=?", id);
        return job;
      });
    } catch (RuntimeException exception) {
      LOG.warn("Store exit handoff failed for task {}", id, exception);
      jdbc.update("""
          UPDATE store_exit_tasks SET status=IF(attempts+1>=?,'blocked','failed'),attempts=attempts+1,
          last_error_code='EXIT_HANDOFF_FAILED',next_attempt_at=DATE_ADD(CURRENT_TIMESTAMP,INTERVAL 1 MINUTE)
          WHERE id=? AND status IN ('pending','failed') AND next_attempt_at<=CURRENT_TIMESTAMP(6)
          """, maxAttempts, id);
      return null;
    }
  }

  // Recovery has just persisted this exact immutable receipt. Reconcile only a
  // failed receipt handoff, never a media task or a restore-related block.
  void receiptPersisted(String operationId, long storeId) {
    int updated = jdbc.update("""
        UPDATE store_exit_tasks SET status='complete',last_error_code=NULL
        WHERE operation_id=? AND media_id=0 AND status IN ('failed','blocked')
          AND last_error_code='EXIT_HANDOFF_FAILED'
        """, operationId);
    if (updated > 0) completeIfReady(operationId, storeId);
  }

  private void completeIfReady(String id, long store) {
    if (mediaFollowup.inspect(id).pending() > 0) return;
    jdbc.update("""
        UPDATE store_exit_operations SET status='COMPLETE' WHERE operation_id=? AND store_id=? AND status='DB_COMMITTED'
        AND NOT EXISTS(SELECT 1 FROM store_exit_tasks WHERE operation_id=? AND status<>'complete')
        AND NOT EXISTS(SELECT 1 FROM stores WHERE id=?)
        """, id, store, id, store);
  }
}

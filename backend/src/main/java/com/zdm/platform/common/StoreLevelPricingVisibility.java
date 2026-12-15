package com.zdm.platform.common;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** A disabled level stays in operational pricing until its last store leaves. */
@Service
public class StoreLevelPricingVisibility {
  private final JdbcTemplate jdbc;
  private final List<StoreLevelPriceSynchronizer> synchronizers;

  public StoreLevelPricingVisibility(JdbcTemplate jdbc, List<StoreLevelPriceSynchronizer> synchronizers) {
    this.jdbc = jdbc;
    this.synchronizers = synchronizers;
  }

  public void created(Long id, String name) {
    synchronizers.forEach(sync -> sync.pricingLevelAdded(id, name, false));
  }

  public void statusChanged(Long id, String name, String before, String after) {
    boolean changed = !before.equals(after) && !referenced(id);
    if ("enabled".equals(after)) {
      if (changed) synchronizers.forEach(sync -> sync.pricingLevelAdded(id, name, true));
      else synchronizers.forEach(sync -> sync.syncEnabledStoreLevel(id));
    } else if (changed) {
      removed(id, name);
    }
  }

  public void storeDetached(Long id) {
    if (id == null) return;
    var names = jdbc.queryForList(
        "SELECT name FROM store_levels WHERE id=? AND status='disabled' FOR UPDATE", String.class, id);
    if (!names.isEmpty() && !referenced(id)) removed(id, names.getFirst());
  }

  // Capture the original order before physical deletion. A disabled level can already be invisible.
  public Runnable prepareRemoval(Long id, String name) {
    var columns = jdbc.query("""
        SELECT id, name, sort_order FROM store_levels l
        WHERE id=? OR status='enabled' OR EXISTS (SELECT 1 FROM stores s WHERE s.store_level_id=l.id)
        ORDER BY sort_order, id
        """, (rs, i) -> new StoreLevelPricingDirectory.Level(rs.getLong(1), rs.getString(2), rs.getInt(3)), id);
    return () -> synchronizers.forEach(sync -> sync.pricingLevelRemoved(id, name, columns));
  }

  private void removed(Long id, String name) {
    prepareRemoval(id, name).run();
  }

  private boolean referenced(Long id) {
    return !jdbc.queryForList("SELECT id FROM stores WHERE store_level_id=? LIMIT 1 FOR UPDATE", Long.class, id).isEmpty();
  }
}

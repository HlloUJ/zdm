package com.zdm.platform.common;

import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Every existing level participates in pricing, independently of store assignment. */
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

  public void refresh(Long id, String commodity) {
    synchronizers.stream().filter(sync -> sync.commodity().equals(commodity))
        .findFirst().orElseThrow().syncEnabledStoreLevel(id);
  }

  // Log the original values and column order while the price rows still exist.
  public void removing(Long id, String name) {
    var columns = jdbc.query("""
        SELECT id, name, sort_order FROM store_levels ORDER BY sort_order, id
        """, (rs, i) -> new StoreLevelPricingDirectory.Level(rs.getLong(1), rs.getString(2), rs.getInt(3)));
    synchronizers.forEach(sync -> sync.pricingLevelRemoved(id, name, columns));
  }
}

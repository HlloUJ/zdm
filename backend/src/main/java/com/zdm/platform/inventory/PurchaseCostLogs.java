package com.zdm.platform.inventory;

import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class PurchaseCostLogs {
  private static final ZoneId LOCAL = ZoneId.of("Asia/Shanghai");
  private final PurchaseCosts costs;
  private final NamedParameterJdbcTemplate jdbc;
  private final PermissionGuard guard;

  public PurchaseCostLogs(PurchaseCosts costs, NamedParameterJdbcTemplate jdbc, PermissionGuard guard) {
    this.costs = costs;
    this.jdbc = jdbc;
    this.guard = guard;
  }

  record Row(long id, long productId, String name, Long skuId, String label, String serialNo,
      String operatorName, LocalDateTime operatedAt) {}
  record Page(List<Row> records, long total, Map<Long, String> photos) {}
  record Amounts(BigDecimal before, BigDecimal after) {}

  // Snapshot ownership survives product changes. List and detail enforce the identical scope.
  private String scope(PurchaseCosts.Kind kind, MapSqlParameterSource params) {
    params.addValue("kind", kind.key);
    String where = " WHERE l.product_kind=:kind";
    var actor = guard.identity();
    if (DataScope.isAll(actor)) return where;
    params.addValue("owner", actor.accountId());
    return where + " AND l.product_created_by_account_id=:owner";
  }

  public Amounts detail(String resource, long id) {
    var kind = costs.authorizeLogs(resource);
    var params = new MapSqlParameterSource("id", id);
    var result = jdbc.query("SELECT before_cost,after_cost FROM purchase_cost_logs l"
        + scope(kind, params) + " AND l.id=:id", params,
        (rs, n) -> new Amounts(rs.getBigDecimal(1), rs.getBigDecimal(2)));
    if (result.isEmpty()) throw new AccessDeniedException("日志不存在或无权查看");
    return result.getFirst();
  }

  public Page list(String resource, String keyword, String operator, LocalDate start, LocalDate end,
      int page, int pageSize) {
    var kind = costs.authorizeLogs(resource);
    if (start != null && end != null && start.isAfter(end)) throw new IllegalArgumentException("开始日期不能晚于结束日期");
    var params = new MapSqlParameterSource();
    var where = new StringBuilder(scope(kind, params));
    if (!keyword.isEmpty()) {
      boolean slab = kind == PurchaseCosts.Kind.SLAB;
      if (slab || !keyword.matches("[0-9]+")) {
        where.append(" AND (LOCATE(:text,l.product_name)>0");
        if (slab) where.append(" OR LOCATE(:text,l.serial_no)>0 OR CAST(l.product_id AS CHAR)=:text");
        where.append(")");
        params.addValue("text", keyword);
      } else {
        try {
          params.addValue("key", Long.parseLong(keyword));
        } catch (NumberFormatException overflow) {
          return new Page(List.of(), 0, Map.of());
        }
        where.append(" AND (l.product_id=:key OR l.sku_id=:key)");
      }
    }
    if (!operator.isEmpty()) {
      where.append(" AND LOCATE(:operator,l.operator_name)>0");
      params.addValue("operator", operator);
    }
    if (start != null) {
      where.append(" AND l.operated_at>=:start");
      params.addValue("start", utc(start));
    }
    if (end != null) {
      where.append(" AND l.operated_at<:end");
      params.addValue("end", utc(end.plusDays(1)));
    }
    long total = jdbc.queryForObject("SELECT COUNT(*) FROM purchase_cost_logs l" + where, params, Long.class);
    int size = Math.clamp(pageSize, 1, 100);
    params.addValue("size", size).addValue("offset", (Math.max(1, page) - 1L) * size);
    // Only the current public product cover is live. No variant photo or slab scan fallback.
    String sql = """
        SELECT l.id,l.product_id,l.product_name,l.sku_id,l.variant_label,l.serial_no,
               l.length_mm,l.width_mm,l.thickness_mm,l.operator_name,l.operated_at,m.id AS photo
        FROM purchase_cost_logs l
        LEFT JOIN %s p ON p.id=l.product_id
        LEFT JOIN media_assets m ON m.id=p.main_image_media_id AND m.media_type='image'
          AND m.access_level='public' AND m.status<>'deleted'
        """.formatted(kind.products()) + where + " ORDER BY l.operated_at DESC,l.id DESC LIMIT :size OFFSET :offset";
    Map<Long, Long> covers = new TreeMap<>();
    var rows = jdbc.query(sql, params, (rs, n) -> {
      long product = rs.getLong("product_id");
      Long photo = rs.getObject("photo", Long.class);
      if (photo != null) covers.put(product, photo);
      String label = kind == PurchaseCosts.Kind.SLAB
          ? dimensions(rs.getBigDecimal("length_mm"), rs.getBigDecimal("width_mm"), rs.getBigDecimal("thickness_mm"))
          : rs.getString("variant_label");
      return new Row(rs.getLong("id"), product, rs.getString("product_name"), rs.getObject("sku_id", Long.class),
          label, rs.getString("serial_no"), rs.getString("operator_name"), rs.getObject("operated_at", LocalDateTime.class));
    });
    return new Page(rows, total, costs.publicPhotos(covers));
  }

  private static String dimensions(BigDecimal length, BigDecimal width, BigDecimal thickness) {
    if (length == null && width == null && thickness == null) return null;
    return dimension(length) + " × " + dimension(width) + " × " + dimension(thickness) + " mm";
  }

  private static String dimension(BigDecimal value) {
    return value == null ? "—" : value.stripTrailingZeros().toPlainString();
  }

  private static LocalDateTime utc(LocalDate date) {
    return date.atStartOfDay(LOCAL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
  }
}

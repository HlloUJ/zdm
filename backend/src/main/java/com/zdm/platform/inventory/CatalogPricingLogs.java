package com.zdm.platform.inventory;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Transactional(readOnly = true)
public class CatalogPricingLogs {
  private static final ZoneId LOCAL = ZoneId.of("Asia/Shanghai");
  private final JdbcTemplate jdbc;
  private final PermissionGuard guard;
  private final ObjectMapper json;
  private final MediaAssetService media;

  public CatalogPricingLogs(JdbcTemplate jdbc, PermissionGuard guard, ObjectMapper json, MediaAssetService media) {
    this.media = media;
    this.jdbc = jdbc;
    this.guard = guard;
    this.json = json;
  }

  record Row(long id, long productId, String name, Long skuId, String label, String serialNo,
      String operatorName, LocalDateTime operatedAt, List<CatalogPriceChanges.Change> changes) {}
  record Page(List<Row> records, long total, int page, int pageSize, Map<Long, String> photos) {}

  private record Kind(String key, String permission) {
    boolean slab() { return key.equals("slab"); }
    String product() { return slab() ? "slab_id" : "product_id"; }
    String name() { return slab() ? "slab_name" : "product_name"; }
  }

  private Kind authorize(String resource) {
    Kind kind = switch (resource) {
      case "finished-products" -> new Kind("finished", "supply-chain.finished-stock-pricing");
      case "accessory-products" -> new Kind("accessory", "supply-chain.accessory-pricing");
      case "slabs" -> new Kind("slab", "supply-chain.slab-pricing");
      default -> throw new AccessDeniedException("无权访问当前定价日志");
    };
    CatalogPricingAccess.requireList(guard, kind.permission());
    guard.requirePermission(kind.permission() + ".operation-log.view");
    return kind;
  }

  public Page list(String resource, String keyword, String operator, LocalDate start, LocalDate end, int page, int size) {
    var kind = authorize(resource);
    if (start != null && end != null && start.isAfter(end)) throw new IllegalArgumentException("开始日期不能晚于结束日期");
    return read(kind, null, null, keyword.strip(), operator.strip(), start, end, Math.max(page, 1), Math.clamp(size, 1, 100));
  }

  public Row detail(String resource, long id, Long skuId) {
    var kind = authorize(resource);
    if (kind.slab() != (skuId == null)) throw new IllegalArgumentException("请核对商品规格");
    var result = read(kind, id, skuId, "", "", null, null, 1, 1);
    if (result.records().isEmpty()) throw new AccessDeniedException("日志不存在或无权查看");
    return result.records().getFirst();
  }

  private LocalDateTime utc(LocalDate date) {
    return date.atStartOfDay(LOCAL).withZoneSameInstant(ZoneOffset.UTC).toLocalDateTime();
  }

  private Page read(Kind kind, Long logId, Long requestedSku, String keyword, String operator,
      LocalDate start, LocalDate end, int page, int size) {
    var args = new ArrayList<Object>();
    var where = new StringBuilder(" WHERE operation_type='PRICE_UPDATE' AND business_client_code='supply-chain'");
    var identity = guard.identity();
    if (!DataScope.isAll(identity)) {
      where.append(" AND product_created_by_account_id=?");
      args.add(identity.accountId());
    }
    boolean all = guard.hasPermission(kind.permission() + ".all.view");
    boolean pending = guard.hasPermission(kind.permission() + ".pending.view");
    boolean priced = guard.hasPermission(kind.permission() + ".priced.view");
    if (!all && !(pending && priced)) {
      where.append(" AND ").append(kind.product()).append(" IN (")
          .append(CatalogPricing.visiblePricingIds(kind.key(), priced)).append(")");
    }
    if (logId != null) { where.append(" AND id=?"); args.add(logId); }
    if (!operator.isEmpty()) { where.append(" AND LOCATE(?,operator_name)>0"); args.add(operator); }
    if (start != null) { where.append(" AND operated_at>=?"); args.add(utc(start)); }
    if (end != null) { where.append(" AND operated_at<?"); args.add(utc(end.plusDays(1))); }
    boolean numeric = keyword.matches("[0-9]+");
    if (numeric && !kind.slab()) {
      if (keyword.length() > 19) return new Page(List.of(), 0, page, size, Map.of());
      // Missing paths are legacy events. Parse those in full before matching an exact SKU ID.
      where.append(" AND (product_id=? OR JSON_CONTAINS(change_details,JSON_OBJECT('skuId',CAST(? AS UNSIGNED)),"
          + " '$.\"销售规格\".pricingItems') IS NOT FALSE)");
      args.add(keyword);
      args.add(keyword);
    } else if (!keyword.isEmpty()) {
      where.append(" AND (LOCATE(?,").append(kind.name()).append(")>0");
      args.add(keyword);
      if (kind.slab()) {
        where.append(" OR LOCATE(?,slab_serial_no)>0 OR CAST(slab_id AS CHAR)=?");
        args.add(keyword);
        args.add(keyword);
      }
      where.append(")");
    }
    // New snapshots carry the exact affected SKU references. Older events need the original price arrays.
    String payload = kind.slab() || logId != null ? "change_details"
        : "COALESCE(JSON_EXTRACT(change_details, '$.\"销售规格\".pricingItems'),change_details)";
    String sql = "SELECT id," + kind.product() + "," + kind.name() + ","
        + (kind.slab() ? "slab_serial_no" : "NULL") + ",operator_name,operated_at," + payload
        + " FROM " + kind.key() + "_operation_logs" + where + " ORDER BY operated_at DESC,id DESC";
    var records = new ArrayList<Row>();
    long offset = ((long) page - 1) * size;
    long[] total = {0};
    // Count after changing the unit from a product event to an individual SKU. Keep only the requested page.
    jdbc.query(connection -> {
      var statement = connection.prepareStatement(sql, java.sql.ResultSet.TYPE_FORWARD_ONLY, java.sql.ResultSet.CONCUR_READ_ONLY);
      statement.setFetchSize(Integer.MIN_VALUE);
      for (int i = 0; i < args.size(); i++) statement.setObject(i + 1, args.get(i));
      return statement;
    }, (RowCallbackHandler) rs -> {
      long product = rs.getLong(2);
      String name = rs.getString(3);
      boolean productMatch = !numeric || kind.slab() || keyword.equals(Long.toString(product));
      for (var item : items(kind, rs.getString(7))) {
        if (logId != null && !Objects.equals(requestedSku, item.skuId())) continue;
        if (!productMatch && !keyword.equals(String.valueOf(item.skuId()))) continue;
        if (total[0]++ < offset || records.size() >= size) continue;
        records.add(new Row(rs.getLong(1), product, name, item.skuId(), item.label(), rs.getString(4),
            rs.getString(5), rs.getObject(6, LocalDateTime.class), logId == null ? null : item.changes()));
      }
    });
    return new Page(records, total[0], page, size, logId == null ? photos(kind, records) : Map.of());
  }

  // Use only the current public cover for the authorized page. Nothing is attached to the media lifecycle.
  private Map<Long, String> photos(Kind kind, List<Row> records) {
    if (records.isEmpty()) return Map.of();
    var assets = new HashMap<Long, Long>();
    String table = kind.slab() ? "slab_inventory" : kind.key() + "_products";
    String cover = kind.slab() ? "COALESCE(p.main_image_media_id,p.scan_image_media_id)" : "p.main_image_media_id";
    new NamedParameterJdbcTemplate(jdbc).query("SELECT p.id,m.id FROM " + table + " p JOIN media_assets m ON m.id="
        + cover + " WHERE p.id IN (:ids) AND m.access_level='public' AND m.media_type='image' AND m.status<>'deleted'",
        Map.of("ids", records.stream().map(Row::productId).distinct().toList()),
        (RowCallbackHandler) rs -> assets.put(rs.getLong(1),rs.getLong(2)));
    var urls = media.publicUrls(assets.values());
    var result = new HashMap<Long, String>();
    assets.forEach((product, asset) -> { if (urls.containsKey(asset)) result.put(product, urls.get(asset)); });
    return result;
  }

  private List<CatalogPriceChanges.Item> items(Kind kind, String data) {
    if (data == null) return List.of();
    try {
      var event = json.readTree(data);
      if (kind.slab()) return CatalogPriceChanges.slab(event);
      if (!event.isArray()) return CatalogPriceChanges.variants(event);
      var refs = new ArrayList<CatalogPriceChanges.Item>();
      for (var entry : event) {
        refs.add(new CatalogPriceChanges.Item(entry.path("skuId").asLong(), entry.path("label").asText(null), List.of()));
      }
      return refs;
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("定价日志读取失败", e);
    }
  }
}

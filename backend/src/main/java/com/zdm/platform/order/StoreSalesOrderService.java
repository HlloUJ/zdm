package com.zdm.platform.order;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class StoreSalesOrderService {
  private static final String PREFIX = "store.order-management.sales";
  private static final List<String> STATUSES = List.of("pending", "confirmed", "shipped", "completed", "cancelled");
  private static final ZoneId STORE_ZONE = ZoneId.of("Asia/Shanghai");
  private static final Pattern PHONE = Pattern.compile("^(\\d{3})\\d+(\\d{4})$");
  private static final String DUE = "(CASE WHEN o.status='cancelled' THEN 0 ELSE o.total_amount END)";
  private static final String OUTSTANDING = "GREATEST(" + DUE + "-o.net_received_amount,0)";
  private static final String REFUND = "GREATEST(o.net_received_amount-" + DUE + ",0)";
  private static final String SCOPED = "o.tenant_id=:tenant AND o.store_id=:store AND o.status IN (:statuses)";
  // A service is a single unit. Acceptance counts once, independently of physical shipments.
  private static final String PROGRESS_SHIPPED = """
      CASE WHEN l.source_type='service' THEN
        CASE WHEN l.cancelled_quantity < l.quantity AND l.service_status IN ('accepted','in_progress','completed')
          THEN 1 ELSE 0 END
        ELSE l.shipped_quantity END
      """;
  private static final String ORDER_LINES = """
      FROM store_sales_orders o
      JOIN LATERAL (
        SELECT COALESCE(SUM(l.quantity-l.cancelled_quantity),0) AS quantity,
          COALESCE(SUM(%1$s),0) AS shipped,
          COALESCE(SUM(GREATEST(l.quantity-l.cancelled_quantity-(%1$s),0)),0) AS pending,
          COALESCE(MAX(l.quantity-l.cancelled_quantity-(%1$s)>l.reserved_quantity),0) AS shortage
        FROM store_sales_order_lines l WHERE l.order_id=o.id
      ) q ON TRUE
      """.formatted(PROGRESS_SHIPPED);
  private static final Map<String, String> PAYMENT_FILTERS = Map.of(
      "unpaid", OUTSTANDING + ">0 AND o.net_received_amount<=0",
      "partial", OUTSTANDING + ">0 AND o.net_received_amount>0",
      "paid", OUTSTANDING + "=0");
  private static final Map<String, String> SHIPMENT_FILTERS = Map.of(
      "partial", "q.pending>0 AND q.shipped>0", "full", "q.pending=0");
  private static final List<Warning> WARNINGS = List.of(
      new Warning("restock", "o.status NOT IN ('pending','cancelled') AND q.shortage=1"),
      new Warning("late", "o.status<>'cancelled' AND o.due_date<:today AND q.pending>0"),
      new Warning("refund", REFUND + ">0"),
      new Warning("shipment", "o.status='completed' AND q.pending>0"),
      new Warning("payment", "o.status='completed' AND " + OUTSTANDING + ">0"));
  private static final String LIST_COLUMNS = """
      SELECT o.id, o.order_no, o.status, o.customer_name, o.customer_phone, o.owner_name, o.creator_name,
        o.created_at, o.updated_at, o.total_amount, o.net_received_amount, q.quantity, q.shipped, q.pending,
      """ + OUTSTANDING + " AS outstanding, " + REFUND + " AS refund, "
      + String.join(", ", WARNINGS.stream().map(w -> "(" + w.condition() + ") AS warning_" + w.code()).toList())
      + " ";

  public record Query(String status, int page, int pageSize, String keyword, Long owner, String payment,
      String shipment, String warning, LocalDate start, LocalDate end) {}
  public record StatusCount(String status, long count) {}
  public record Owner(String id, String name) {}
  public record Line(String id, String sku, String name, String specification, String unit, String imageUrl,
      boolean manualEntry, boolean customized, BigDecimal price, BigDecimal amount, int quantity, int cancelled,
      int shipped, int pending, String sourceType, String serviceStatus) {}
  public record Order(String id, String number, String status, String customerName, String phone, String ownerName,
      String creator, LocalDateTime createdAt, BigDecimal total, BigDecimal received, BigDecimal outstanding,
      BigDecimal refund, long quantity, long shipped, long pending, List<String> warnings, List<Line> lines, String version) {}
  public record Page(String status, List<StatusCount> statuses, List<Owner> owners, List<Order> items, long total) {}
  private record Warning(String code, String condition) {}

  private final NamedParameterJdbcTemplate jdbc;
  private final PermissionGuard permissions;

  public StoreSalesOrderService(NamedParameterJdbcTemplate jdbc, PermissionGuard permissions) {
    this.jdbc = jdbc;
    this.permissions = permissions;
  }

  @Transactional(readOnly = true)
  public Page list(Query query) {
    var identity = requireStoreIdentity();
    DataScope.requireConfigured(identity);
    var granted = STATUSES.stream().filter(status -> permissions.hasPermission(PREFIX + "." + status + ".view")).toList();
    if (granted.isEmpty()) throw new AccessDeniedException("无权查看销售订单");
    String status = query.status() == null ? granted.getFirst() : query.status();
    if (!"all".equals(status)) {
      if (!STATUSES.contains(status)) throw new IllegalArgumentException("订单状态不正确");
      if (!granted.contains(status)) throw new AccessDeniedException("无权查看该状态的销售订单");
    }
    validate(query, status);

    var params = new MapSqlParameterSource()
        .addValue("tenant", identity.tenantId()).addValue("store", identity.storeId())
        .addValue("statuses", granted).addValue("status", status).addValue("today", LocalDate.now(STORE_ZONE));
    String scope = orderScope(identity, params);
    var counts = new LinkedHashMap<String, Long>();
    jdbc.query("SELECT o.status,COUNT(*) AS total FROM store_sales_orders o WHERE " + scope + " GROUP BY o.status",
        params, (row) -> { counts.put(row.getString("status"), row.getLong("total")); });
    var statuses = granted.stream().map(value -> new StatusCount(value, counts.getOrDefault(value, 0L))).toList();
    var owners = jdbc.query("SELECT o.owner_account_id,MAX(o.owner_name) AS name FROM store_sales_orders o WHERE "
        + scope + " GROUP BY o.owner_account_id ORDER BY name,o.owner_account_id", params,
        (row, index) -> new Owner(row.getString("owner_account_id"), row.getString("name")));

    String where = filters(scope, query, params);
    long total = jdbc.queryForObject("SELECT COUNT(*) " + ORDER_LINES + where, params, Long.class);
    if (total == 0 || ((long) query.page() - 1) * query.pageSize() >= total) {
      return new Page(status, statuses, owners, List.of(), total);
    }

    params.addValue("limit", query.pageSize()).addValue("offset", ((long) query.page() - 1) * query.pageSize());
    var orders = jdbc.query(LIST_COLUMNS + ORDER_LINES + where + " ORDER BY o.status_at DESC,o.id DESC LIMIT :limit OFFSET :offset",
        params, (row, index) -> mapOrder(row));
    var lines = lines(orders.stream().map(order -> Long.parseLong(order.id())).toList());
    var items = orders.stream().map(order -> new Order(order.id(), order.number(), order.status(), order.customerName(),
        order.phone(), order.ownerName(), order.creator(), order.createdAt(), order.total(), order.received(),
        order.outstanding(), order.refund(), order.quantity(), order.shipped(), order.pending(), order.warnings(),
        List.copyOf(lines.getOrDefault(order.id(), List.of())), order.version())).toList();
    return new Page(status, statuses, owners, items, total);
  }

  private static String orderScope(CurrentIdentity identity, MapSqlParameterSource params) {
    String scope = SCOPED;
    if (!DataScope.isAll(identity)) {
      scope += " AND o.owner_account_id=:account";
      params.addValue("account", identity.accountId());
    }
    return scope;
  }

  public record Detail(String id, String recipientName, String recipientPhone, String deliveryRegion,
      String deliveryDetail, String note) {}

  @Transactional(readOnly = true)
  public Detail detail(long id, String status) {
    var identity = requireStoreIdentity();
    DataScope.requireConfigured(identity);
    String prefix = PREFIX + "." + status;
    if (!STATUSES.contains(status) || !permissions.hasPermission(prefix + ".view")
        || !permissions.hasPermission(prefix + ".detail")) {
      throw new AccessDeniedException("无权查看销售订单详情");
    }
    var params = new MapSqlParameterSource()
        .addValue("tenant", identity.tenantId()).addValue("store", identity.storeId())
        .addValue("statuses", List.of(status)).addValue("id", id);
    String sql = "SELECT o.id,o.recipient_name,o.recipient_phone,o.delivery_region,o.delivery_detail,o.order_note "
        + "FROM store_sales_orders o WHERE " + orderScope(identity, params) + " AND o.id=:id";
    return jdbc.query(sql, params, (row, index) -> {
      String phone = row.getString("recipient_phone");
      var match = PHONE.matcher(phone == null ? "" : phone);
      return new Detail(row.getString("id"), row.getString("recipient_name"),
          match.matches() ? match.replaceFirst("$1****$2") : null, row.getString("delivery_region"),
          row.getString("delivery_detail"), row.getString("order_note"));
    }).stream().findFirst().orElseThrow(() -> new AccessDeniedException("无权查看销售订单详情"));
  }

  CurrentIdentity requireStoreIdentity() {
    CurrentIdentity identity = permissions.identity();
    if (!"admin".equals(identity.clientCode()) || identity.tenantId() == null || identity.storeId() == null) {
      throw new AccessDeniedException("请先切换到城市合伙人门店身份");
    }
    Boolean enabled = jdbc.queryForObject("""
        SELECT EXISTS(SELECT 1 FROM stores
          WHERE id=:store AND tenant_id=:tenant AND type='cityPartner' AND status='enabled')
        """, Map.of("store", identity.storeId(), "tenant", identity.tenantId()), Boolean.class);
    if (!Boolean.TRUE.equals(enabled)) {
      throw new AccessDeniedException("当前身份不属于可用的城市合伙人门店");
    }
    return identity;
  }

  private static void validate(Query query, String status) {
    if (query.page() < 1 || query.pageSize() < 1 || query.pageSize() > 100) {
      throw new IllegalArgumentException("分页参数不正确");
    }
    if ((query.keyword() != null && query.keyword().length() > 200) || (query.owner() != null && query.owner() <= 0)) {
      throw new IllegalArgumentException("查询参数不正确");
    }
    if (query.shipment() != null && !"shipped".equals(status)) {
      throw new IllegalArgumentException("当前状态不支持按发货进度查询");
    }
    if (!validSqlDate(query.start()) || !validSqlDate(query.end())) {
      throw new IllegalArgumentException("查询日期不正确");
    }
    if (query.start() != null && query.end() != null && query.end().isBefore(query.start())) {
      throw new IllegalArgumentException("结束日期不能早于开始日期");
    }
  }

  private static boolean validSqlDate(LocalDate date) {
    return date == null || (date.getYear() >= 1000 && date.getYear() <= 9999);
  }

  private static String filters(String scope, Query query, MapSqlParameterSource params) {
    // The scope already restricts every row to granted statuses, the active store and the owner scope.
    var where = new StringBuilder("WHERE ").append(scope);
    if (!"all".equals(query.status())) where.append(" AND o.status=:status");
    if (query.keyword() != null && !query.keyword().isBlank()) {
      where.append(" AND LOCATE(:keyword,CAST(CONCAT_WS(' ',o.order_no,o.customer_name,o.customer_phone) AS BINARY))>0");
      params.addValue("keyword", query.keyword().strip());
    }
    if (query.owner() != null) {
      where.append(" AND o.owner_account_id=:owner");
      params.addValue("owner", query.owner());
    }
    appendFilter(where, PAYMENT_FILTERS, query.payment());
    appendFilter(where, SHIPMENT_FILTERS, query.shipment());
    if (query.warning() != null) {
      var warning = WARNINGS.stream().filter(entry -> entry.code().equals(query.warning())).findFirst()
          .orElseThrow(() -> new IllegalArgumentException("异常条件不正确"));
      where.append(" AND (").append(warning.condition()).append(')');
    }
    if (query.start() != null) {
      where.append(" AND o.created_at>=:start");
      params.addValue("start", query.start().atStartOfDay());
    }
    if (query.end() != null) {
      where.append(" AND o.created_at<=:end");
      params.addValue("end", query.end().atTime(23, 59, 59, 999_999_000));
    }
    return where.toString();
  }

  private static void appendFilter(StringBuilder where, Map<String, String> filters, String selected) {
    if (selected == null) return;
    String clause = filters.get(selected);
    if (clause == null) throw new IllegalArgumentException("筛选条件不正确");
    where.append(" AND (").append(clause).append(')');
  }

  private static Order mapOrder(ResultSet row) throws SQLException {
    var warnings = new ArrayList<String>();
    for (var warning : WARNINGS) {
      if (row.getBoolean("warning_" + warning.code())) warnings.add(warning.code());
    }
    return new Order(row.getString("id"), row.getString("order_no"), row.getString("status"),
        row.getString("customer_name"), PHONE.matcher(row.getString("customer_phone")).replaceFirst("$1****$2"),
        row.getString("owner_name"), row.getString("creator_name"), row.getObject("created_at", LocalDateTime.class),
        row.getBigDecimal("total_amount"), row.getBigDecimal("net_received_amount"), row.getBigDecimal("outstanding"),
        row.getBigDecimal("refund"), row.getLong("quantity"), row.getLong("shipped"), row.getLong("pending"),
        List.copyOf(warnings), List.of(), row.getObject("updated_at", LocalDateTime.class).toString());
  }

  private Map<String, List<Line>> lines(List<Long> ids) {
    if (ids.isEmpty()) return Map.of();
    var result = new LinkedHashMap<String, List<Line>>();
    jdbc.query("""
        SELECT id,order_id,sku,product_name,specification,unit,image_url,manual_entry,customized,unit_price,line_amount,
          quantity,cancelled_quantity,source_type,
          CASE WHEN source_type='service' THEN COALESCE(service_status,'not_started') END AS service_status,
          %1$s AS shipped, GREATEST(quantity-cancelled_quantity-(%1$s),0) AS pending
        FROM store_sales_order_lines l WHERE order_id IN (:ids) ORDER BY order_id,id
        """.formatted(PROGRESS_SHIPPED), new MapSqlParameterSource("ids", ids), (row) -> {
      var line = new Line(row.getString("id"), row.getString("sku"), row.getString("product_name"),
          row.getString("specification"), row.getString("unit"), row.getString("image_url"),
          row.getBoolean("manual_entry"), row.getBoolean("customized"),
          row.getBigDecimal("unit_price"), row.getBigDecimal("line_amount"), row.getInt("quantity"),
          row.getInt("cancelled_quantity"), row.getInt("shipped"), row.getInt("pending"),
          row.getString("source_type"), row.getString("service_status"));
      result.computeIfAbsent(row.getString("order_id"), key -> new ArrayList<>()).add(line);
    });
    return result;
  }
}

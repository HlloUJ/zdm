package com.zdm.platform.order;

import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SalesOrderConfirmation {
  record Input(String context, String version) {}
  record Issue(String section, String field, String lineId, String name) {}
  record Result(String version, String warning, List<Issue> issues, boolean confirmed) {}
  private record Header(long owner, String status, String version, BigDecimal total,
                        String name, String phone, String recipient, String contact,
                        String regionCode, String region, String detail) {}
  private record Item(String id, String name, String specification, String type, String specKey,
                      int quantity, BigDecimal price, BigDecimal amount) {}
  private final JdbcTemplate jdbc;
  private final StoreSalesOrderService orders;
  private final PermissionGuard permissions;
  private final StoreExitTargetService fence;

  SalesOrderConfirmation(JdbcTemplate jdbc, StoreSalesOrderService orders, PermissionGuard permissions,
                         StoreExitTargetService fence) {
    this.jdbc = jdbc;
    this.orders = orders;
    this.permissions = permissions;
    this.fence = fence;
  }

  @Transactional(readOnly = true)
  public Result check(long id, Input input) {
    return process(id, input, false);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Result confirm(long id, Input input) {
    return process(id, input, true);
  }

  private Result process(long id, Input input, boolean submit) {
    CurrentIdentity store = orders.requireStoreIdentity();
    DataScope.requireConfigured(store);
    permissions.requirePermission("store.order-management.sales.pending.view");
    permissions.requirePermission("store.order-management.sales.pending.confirm");
    String context = store.tenantId() + ":" + store.storeId() + ":" + store.accountId();
    if (input == null || !context.equals(input.context())) throw new AccessDeniedException("门店身份已变化");
    if (submit && (!fence.lockStore(store.storeId()) || jdbc.queryForList("""
        SELECT id FROM stores WHERE id=? AND tenant_id=? AND type='cityPartner' AND status='enabled' FOR UPDATE
        """, Long.class, store.storeId(), store.tenantId()).isEmpty())) throw new AccessDeniedException("门店不可用");
    Header order = jdbc.query("""
        SELECT owner_account_id,status,updated_at,total_amount,customer_name,customer_phone,
               recipient_name,recipient_phone,delivery_region_code,delivery_region,delivery_detail
        FROM store_sales_orders WHERE id=? AND tenant_id=? AND store_id=?
        """ + (submit ? " FOR UPDATE" : ""), (r, n) -> new Header(r.getLong(1), r.getString(2),
            r.getObject(3, LocalDateTime.class).toString(), r.getBigDecimal(4), r.getString(5),
            r.getString(6), r.getString(7), r.getString(8), r.getString(9), r.getString(10), r.getString(11)),
        id, store.tenantId(), store.storeId()).stream().findFirst()
        .orElseThrow(() -> new AccessDeniedException("订单不存在或无权操作"));
    DataScope.requireAccess(store, order.owner());
    if (!"pending".equals(order.status())) {
      String reason = switch (order.status()) {
        case "confirmed" -> "该订单已确认，请刷新列表";
        case "cancelled" -> "该订单已取消，无法确认";
        default -> "订单已不在待确认状态，请刷新列表";
      };
      return new Result(null, reason, List.of(), false);
    }
    if (!order.version().equals(input.version())) {
      return new Result(null, "订单信息已发生变化，请重新核对后再确认订单", List.of(), false);
    }
    List<Issue> issues = validate(store, id, order, submit);
    if (!issues.isEmpty() || !submit) return new Result(order.version(), null, issues, false);
    int changed = jdbc.update("""
        UPDATE store_sales_orders SET status='confirmed', status_at=CURRENT_TIMESTAMP(3),
          confirmed_at=CURRENT_TIMESTAMP(3), confirmed_by_account_id=?, confirmed_amount=total_amount,
          confirmation_log=JSON_OBJECT('action','确认订单','from','pending','to','confirmed',
            'accountId',?,'name',?,'amount',total_amount,'at',CURRENT_TIMESTAMP(3)),
          updated_at=GREATEST(CURRENT_TIMESTAMP(3),TIMESTAMPADD(MICROSECOND,1000,updated_at))
        WHERE id=? AND tenant_id=? AND store_id=? AND status='pending' AND confirmed_at IS NULL
        """, store.accountId(), store.accountId(), store.displayName(), id, store.tenantId(), store.storeId());
    if (changed != 1) throw new IllegalStateException("订单状态已变化");
    return new Result(order.version(), null, List.of(), true);
  }

  private boolean ownerAvailable(CurrentIdentity store, long owner, boolean lock) {
    if (owner == store.accountId() && store.employeeId() == null) return true;
    return !jdbc.queryForList("""
        SELECT a.id FROM accounts a JOIN account_identities i ON i.account_id=a.id
        LEFT JOIN employees e ON i.identity_type='employee' AND i.subject_id=e.id
        WHERE a.id=? AND a.status='enabled' AND i.client_code=? AND i.status='enabled'
          AND i.tenant_id=? AND i.store_id=? AND (i.identity_type='store_admin'
            OR (i.identity_type='employee' AND e.status='enabled' AND e.account_id=a.id
              AND e.tenant_id=i.tenant_id AND e.store_id=i.store_id AND e.client_code=i.client_code))
        """ + (lock ? " FOR UPDATE" : ""), Long.class, owner, store.clientCode(), store.tenantId(), store.storeId()).isEmpty();
  }

  private static boolean blank(String text) {
    return text == null || text.isBlank();
  }

  private List<Issue> validate(CurrentIdentity store, long id, Header o, boolean lock) {
    List<Issue> errors = new ArrayList<>();
    if (o.owner() <= 0) errors.add(new Issue("owner", "missing", null, null));
    else if (!ownerAvailable(store, o.owner(), lock)) errors.add(new Issue("owner", "inactive", null, null));
    if (blank(o.name())) errors.add(new Issue("buyer", "buyerName", null, null));
    if (blank(o.phone())) errors.add(new Issue("buyer", "phone", null, null));
    if (blank(o.recipient())) errors.add(new Issue("shipping", "recipientName", null, null));
    if (blank(o.contact())) errors.add(new Issue("shipping", "recipientPhone", null, null));
    if (blank(o.region()) || !Objects.toString(o.regionCode(), "").matches("[0-9]{6}"))
      errors.add(new Issue("shipping", "region", null, null));
    if (blank(o.detail())) errors.add(new Issue("shipping", "detail", null, null));

    // Never consult live product, service, price or inventory data during confirmation.
    var lines = jdbc.query("""
        SELECT id,product_name,specification,source_type,source_product_id,source_sku_id,sku,
               manual_entry,quantity,unit_price,line_amount
        FROM store_sales_order_lines WHERE order_id=? ORDER BY id
        """ + (lock ? " FOR UPDATE" : ""), (r, n) -> {
      String type = r.getString("source_type");
      String spec = r.getString("source_sku_id");
      String key = r.getBoolean("manual_entry") ? null : spec != null || "service".equals(type)
          ? type + ":" + r.getString("source_product_id") + ":" + spec : r.getString("sku");
      return new Item(r.getString("id"), r.getString("product_name"), r.getString("specification"),
          type, key, r.getInt("quantity"), r.getBigDecimal("unit_price"), r.getBigDecimal("line_amount"));
    }, id);
    if (lines.isEmpty()) errors.add(new Issue("goods", "empty", null, null));
    var specs = new HashSet<String>();
    BigDecimal sum = BigDecimal.ZERO;
    for (Item line : lines) {
      if (blank(line.name())) errors.add(new Issue("goods", "name", line.id(), null));
      if (!"service".equals(line.type()) && blank(line.specification()))
        errors.add(new Issue("goods", "specification", line.id(), line.name()));
      if (!blank(line.specKey()) && !specs.add(line.specKey()))
        errors.add(new Issue("goods", "duplicate", line.id(), line.name()));
      if (line.quantity() <= 0) errors.add(new Issue("goods", "quantity", line.id(), line.name()));
      if (line.price().signum() < 0) errors.add(new Issue("goods", "price", line.id(), line.name()));
      if (line.price().multiply(BigDecimal.valueOf(line.quantity())).compareTo(line.amount()) != 0)
        errors.add(new Issue("goods", "amount", line.id(), line.name()));
      sum = sum.add(line.amount());
    }
    if (o.total().signum() < 0 || sum.compareTo(o.total()) != 0)
      errors.add(new Issue("total", "total", null, null));
    return errors;
  }
}

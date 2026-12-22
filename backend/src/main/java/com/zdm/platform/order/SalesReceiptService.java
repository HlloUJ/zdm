package com.zdm.platform.order;

import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.media.MediaCleanupService;
import com.zdm.platform.media.MediaReferenceService;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.time.format.ResolverStyle;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class SalesReceiptService {
  private static final String PERMISSION = "store.order-management.sales.";
  private static final Set<String> CHANNELS = Set.of("现金", "银行转账", "微信", "支付宝");
  private static final DateTimeFormatter MINUTE = DateTimeFormatter.ofPattern("uuuu-MM-dd HH:mm")
      .withResolverStyle(ResolverStyle.STRICT);

  record Item(Long paymentNameId, Long version, String channel, BigDecimal amount, String receivedAt,
      List<Long> proofIds) {}
  record Input(String context, UUID requestId, String version, String remark, List<Item> items) {}
  record Goods(String name, String specification, int quantity) {}
  record Snapshot(String id, String number, String status, String version, String customerName, String phone,
      String address, String ownerName, LocalDateTime createdAt, String total, String received,
      List<Goods> lines) {}
  private record Order(long owner, String status, String version, BigDecimal total, BigDecimal received) {}
  private record PaymentName(String name, long version) {}

  private final JdbcTemplate jdbc;
  private final StoreSalesOrderService orders;
  private final PermissionGuard permissions;
  private final StoreExitTargetService fence;
  private final MediaAssetService media;
  private final MediaReferenceService references;
  private final MediaCleanupService cleanup;

  SalesReceiptService(JdbcTemplate jdbc, StoreSalesOrderService orders, PermissionGuard permissions,
      StoreExitTargetService fence, MediaAssetService media, MediaReferenceService references, MediaCleanupService cleanup) {
    this.jdbc = jdbc;
    this.orders = orders;
    this.permissions = permissions;
    this.fence = fence;
    this.media = media;
    this.references = references;
    this.cleanup = cleanup;
  }

  private CurrentIdentity identity(String context, boolean lock) {
    var user = orders.requireStoreIdentity();
    DataScope.requireConfigured(user);
    String current = user.tenantId() + ":" + user.storeId() + ":" + user.accountId();
    if (!current.equals(context)) throw new AccessDeniedException("门店身份已变化，请重新打开登记收款");
    if (lock && (!fence.lockStore(user.storeId()) || jdbc.queryForList("""
        SELECT id FROM stores WHERE id=? AND tenant_id=? AND status='enabled' AND type='cityPartner' FOR UPDATE
        """, Long.class, user.storeId(), user.tenantId()).isEmpty())) {
      throw new AccessDeniedException("门店不可用");
    }
    return user;
  }

  private Order authorize(long id, CurrentIdentity user, boolean lock) {
    var order = jdbc.query("""
        SELECT owner_account_id,status,updated_at,total_amount,net_received_amount FROM store_sales_orders
        WHERE id=? AND tenant_id=? AND store_id=?
        """ + (lock ? " FOR UPDATE" : ""), (rs, i) -> new Order(rs.getLong(1), rs.getString(2),
            rs.getObject(3, LocalDateTime.class).toString(), rs.getBigDecimal(4), rs.getBigDecimal(5)),
        id, user.tenantId(), user.storeId()).stream().findFirst()
        .orElseThrow(() -> new AccessDeniedException("无权访问该订单"));
    DataScope.requireAccess(user, order.owner());
    permissions.requirePermission(PERMISSION + order.status() + ".view");
    if ("cancelled".equals(order.status())) throw new OperationBlockedException("已取消订单不能新增收款");
    permissions.requirePermission(PERMISSION + order.status() + ".receipt");
    return order;
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Snapshot snapshot(long id, String context) {
    var user = identity(context, false);
    var order = authorize(id, user, false);
    var lines = jdbc.query("""
        SELECT product_name,specification,quantity-cancelled_quantity FROM store_sales_order_lines
        WHERE order_id=? AND quantity>cancelled_quantity ORDER BY id
        """, (rs, i) -> new Goods(rs.getString(1), rs.getString(2), rs.getInt(3)), id);
    return jdbc.queryForObject("""
        SELECT order_no,customer_name,customer_phone,CONCAT_WS(' ',delivery_region,delivery_detail),owner_name,created_at
        FROM store_sales_orders WHERE id=? AND tenant_id=? AND store_id=?
        """, (rs, i) -> new Snapshot(Long.toString(id), rs.getString(1), order.status(), order.version(),
            rs.getString(2), StoreSalesOrderService.PHONE.matcher(rs.getString(3)).replaceFirst("$1****$2"),
            rs.getString(4).strip(), rs.getString(5), rs.getObject(6, LocalDateTime.class), order.total().toPlainString(),
            order.received().toPlainString(), lines), id, user.tenantId(), user.storeId());
  }

  @Transactional
  public String upload(long id, String context, MultipartFile file) {
    authorize(id, identity(context, true), true);
    return media.uploadReceiptProof(file).id().toString();
  }

  @Transactional
  public void release(long id, String context, long proofId) {
    var user = identity(context, true);
    authorize(id, user, true);
    requireProof(proofId, user);
    cleanup.enqueueAfterCommit(List.of(proofId), "取消收款凭证上传");
  }

  private void requireProof(long id, CurrentIdentity user) {
    var proof = media.requireAvailableForUpdate(id);
    if (!"temporary".equals(proof.getStatus()) || !"store-receipt".equals(proof.getAccessLevel())
        || !Objects.equals(user.accountId(), proof.getCreatedByAccountId())
        || !Objects.equals(user.storeId(), proof.getStoreId()) || !Objects.equals(user.tenantId(), proof.getTenantId())) {
      throw new OperationBlockedException("收款凭证不可用，请重新上传");
    }
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void register(long id, Input input) {
    var user = identity(input.context(), true);
    var order = authorize(id, user, true);
    if (input.requestId() == null || input.items() == null || input.items().isEmpty()) {
      throw new IllegalArgumentException("请填写收款明细");
    }
    if (input.remark() != null && input.remark().length() > 200) {
      throw new FieldValidationException("remark", "备注最多输入200个字符");
    }
    // Serialize on the order. An uncertain retry cannot post a second batch.
    if (Boolean.TRUE.equals(jdbc.queryForObject("""
        SELECT EXISTS(SELECT 1 FROM store_sales_order_receipts WHERE order_id=? AND request_id=?)
        """, Boolean.class, id, input.requestId().toString()))) {
      throw new OperationBlockedException("本次收款已登记，请刷新订单核对");
    }
    var names = new HashMap<Long, PaymentName>();
    jdbc.query("""
        SELECT id,name,version FROM store_payment_names
        WHERE tenant_id=? AND store_id=? AND enabled=TRUE AND deleted_at IS NULL ORDER BY id FOR UPDATE
        """, rs -> { names.put(rs.getLong(1), new PaymentName(rs.getString(2), rs.getLong(3))); },
        user.tenantId(), user.storeId());
    if (input.items().size() > names.size()) throw new OperationBlockedException("款项数量超过门店可用配置，请重新打开登记收款");
    var used = new HashSet<Long>();
    var proofs = new HashSet<Long>();
    BigDecimal sum = BigDecimal.ZERO;
    for (int i = 0; i < input.items().size(); i++) {
      var item = input.items().get(i);
      String field = "items[" + i + "].";
      if (item == null) throw new IllegalArgumentException("请填写收款明细");
      var name = names.get(item.paymentNameId());
      if (name == null || !Objects.equals(item.version(), name.version())) {
        throw new OperationBlockedException("款项配置已变化，请重新打开登记收款");
      }
      if (!used.add(item.paymentNameId())) throw new FieldValidationException(field + "nature", "每个款项限选一次");
      if (item.channel() == null || !CHANNELS.contains(item.channel())) {
        throw new FieldValidationException(field + "method", "请选择收款渠道");
      }
      if (item.amount() == null || item.amount().signum() <= 0 || item.amount().scale() > 2
          || item.amount().precision() - item.amount().scale() > 14) {
        throw new FieldValidationException(field + "amount", "请输入大于 0 且最多两位小数的金额");
      }
      sum = sum.add(item.amount());
      if (sum.add(order.received()).compareTo(order.total()) > 0) {
        throw new FieldValidationException(field + "amount", "已收金额与本次收款合计不能超过订单总金额，当前待收 "
            + order.total().subtract(order.received()).max(BigDecimal.ZERO).toPlainString() + " 元");
      }
      try {
        var time = LocalDateTime.parse(Objects.toString(item.receivedAt(), ""), MINUTE);
        if (time.getYear() < 1000 || time.getYear() > 9999) throw new DateTimeParseException("year", "", 0);
      } catch (DateTimeParseException ex) {
        throw new FieldValidationException(field + "at", "请输入正确的实际时间");
      }
      if (item.proofIds() == null || item.proofIds().size() > 5 || item.proofIds().stream().anyMatch(p -> p == null || !proofs.add(p))) {
        throw new FieldValidationException(field + "proof", "每笔最多上传 5 个凭证，凭证不能重复使用");
      }
    }
    if (!order.version().equals(input.version())) throw new OperationBlockedException("订单已变化，请重新打开登记收款核对");
    proofs.stream().sorted().forEach(proof -> requireProof(proof, user));
    for (var item : input.items()) {
      insert(id, user, input, item, names.get(item.paymentNameId()).name());
    }
    jdbc.update("""
        UPDATE store_sales_orders SET net_received_amount=net_received_amount+?,
          updated_at=GREATEST(CURRENT_TIMESTAMP(3), TIMESTAMPADD(MICROSECOND,1000,updated_at))
        WHERE id=? AND tenant_id=? AND store_id=?
        """, sum, id, user.tenantId(), user.storeId());
  }

  private void insert(long id, CurrentIdentity user, Input input, Item item, String name) {
    jdbc.update("""
        INSERT INTO store_sales_order_receipts
        (tenant_id,store_id,order_id,request_id,payment_name_id,payment_name_version,payment_name,
         channel,amount,received_at,remark,created_by_account_id,creator_name)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, user.tenantId(), user.storeId(), id, input.requestId().toString(), item.paymentNameId(),
        item.version(), name, item.channel(), item.amount(), LocalDateTime.parse(item.receivedAt(), MINUTE),
        Objects.toString(input.remark(), ""), user.accountId(), user.displayName());
    if (!item.proofIds().isEmpty()) {
      Long receipt = jdbc.queryForObject("SELECT LAST_INSERT_ID()", Long.class);
      Map<String, Long> fields = new LinkedHashMap<>();
      for (int i = 0; i < item.proofIds().size(); i++) fields.put("proof-" + i, item.proofIds().get(i));
      references.replace("STORE_RECEIPT_PROOF", receipt, fields);
    }
  }
}

package com.zdm.platform.order;

import com.zdm.platform.media.MediaAsset;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.media.MediaCleanupService;
import com.zdm.platform.media.MediaReferenceService;
import com.zdm.platform.order.SalesCashierCatalog.ProductKey;
import com.zdm.platform.order.StoreSalesOrderService.Owner;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.math.BigDecimal;
import java.sql.Statement;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

@Service
public class SalesCashierService {
  private static final String PERMISSION = "store.order-management.sales.";
  private static final String IMAGE_DOMAIN = "STORE_SALES_ORDER_IMAGE";
  private static final String IMAGE_ACCESS = "store-order";
  private static final ZoneId STORE_ZONE = ZoneId.of("Asia/Shanghai");

  record Input(String context, String requestId, Long ownerAccountId, String note, List<LineInput> lines,
      Contact contact, Long copyFrom) {}
  record Contact(String name, String phone, String recipientName, String recipientPhone,
      String regionCode, String region, String detail) {}
  record Check(String context, List<LineInput> lines) {}
  // Client display values are only for comparison. Order snapshots still come from the catalog.
  record Shown(String name, String specification, String imageUrl, String specImageUrl) {}
  record Change(String reason, String name, String specification, String imageUrl, String specImageUrl,
                long cents, Integer stock, boolean allowOversell) {}
  record Issue(String reason, Integer available, boolean deleted, Change update) {
    Issue(String reason) { this(reason, null, false, null); }
  }
  static final class UnavailableLine extends IllegalArgumentException {
    UnavailableLine(String message) { super(message); }
  }

  record Lookup(String context, Long ownerAccountId, String phone) {}
  record CustomerCheck(boolean found, String name, long purchases) {}
  private record Customer(long id, String name) {}
  record LineInput(String product, String spec, Long cents, Integer quantity, boolean customized,
                   String name, String specification, Long imageId, Long lineId, Long copiedLineId, Shown shown) {}
  record EditInput(String context, String version, Long ownerAccountId, String note, List<LineInput> lines,
                   Contact contact) {}
  record EditOrder(String id, String number, String version, String ownerAccountId, String ownerName, String note,
                   Contact contact, List<EditLine> lines) {}
  record EditLine(String lineId, String product, String spec, String name, String specification, String imageUrl,
                  long cents, int quantity, boolean customized, boolean manualEntry, String specImageUrl,
                  Integer stock, Boolean allowOversell) {}
  private record Header(String status, String number, LocalDateTime version, long owner, String ownerName, Long customer,
                        String note, Contact contact) {}
  private record SavedLine(long id, Line line, boolean manual, boolean fulfilled) {
    String spec() {
      if (line.product() == null) return null;
      return line.product().value() + (line.sku() == null ? "" : ":" + line.sku());
    }

    EditLine forEdit(SalesCashierCatalog.SelectedSpec current) {
      return new EditLine(Long.toString(id), line.product() == null ? null : line.product().value(), spec(),
          line.name(), line.specification(), line.imageUrl(), line.cents(), line.quantity(), line.customized(), manual, null,
          current == null ? null : current.stock(), current == null ? null : current.allowOversell());
    }
  }

  record Created(String id, String number) {}
  private record Line(ProductKey product, Long sku, String code, String name, String specification,
                      String imageUrl, Long imageId, long cents, int quantity, boolean customized) {
    long amount() {
      if (cents > SalesCashierCatalog.MAX_CENTS / quantity) throw new IllegalArgumentException("商品金额超出可保存范围");
      return cents * quantity;
    }
  }
  private record ImageOrder(String status, long owner) {}

  private final JdbcTemplate jdbc;
  private final StoreSalesOrderService orders;
  private final PermissionGuard permissions;
  private final StoreExitTargetService fence;
  private final SalesCashierCatalog catalog;
  private final MediaAssetService media;
  private final MediaReferenceService references;
  private final MediaCleanupService cleanup;

  SalesCashierService(JdbcTemplate jdbc, StoreSalesOrderService orders, PermissionGuard permissions,
      StoreExitTargetService fence, SalesCashierCatalog catalog, MediaAssetService media,
      MediaReferenceService references, MediaCleanupService cleanup) {
    this.jdbc = jdbc;
    this.orders = orders;
    this.permissions = permissions;
    this.fence = fence;
    this.catalog = catalog;
    this.media = media;
    this.references = references;
    this.cleanup = cleanup;
  }

  private CurrentIdentity storeIdentity() {
    CurrentIdentity identity = orders.requireStoreIdentity();
    DataScope.requireConfigured(identity);
    return identity;
  }

  private CurrentIdentity cashierStore(String context) {
    CurrentIdentity store = storeIdentity();
    permissions.requireAnyPermission(PERMISSION + "pending.create", PERMISSION + "pending.edit");
    String expected = store.tenantId() + ":" + store.storeId() + ":" + store.accountId();
    if (!expected.equals(context)) throw new AccessDeniedException("门店身份已变化，请重新打开收银台");
    return store;
  }

  private CurrentIdentity lockCashierStore(String context) {
    CurrentIdentity store = cashierStore(context);
    if (!fence.lockStore(store.storeId()) || jdbc.queryForList("""
        SELECT id FROM stores WHERE id=? AND tenant_id=? AND status='enabled' FOR UPDATE
        """, Long.class, store.storeId(), store.tenantId()).isEmpty()) {
      throw new AccessDeniedException("门店不可用");
    }
    return store;
  }

  // Use the same live roster for the picker and the locked check when submitting.
  private static final String OWNER_QUERY = """
      SELECT a.id, a.display_name FROM employees e JOIN accounts a ON a.id=e.account_id
      WHERE e.client_code=? AND e.tenant_id=? AND e.store_id=?
        AND e.status='enabled' AND a.status='enabled'
      """;

  @Transactional(readOnly = true)
  public List<Owner> owners(String context) {
    CurrentIdentity store = cashierStore(context);
    if (!permissions.hasPermission(PERMISSION + "pending.create")) {
      permissions.requirePermission(PERMISSION + "pending.view");
      permissions.requirePermission(PERMISSION + "pending.terms");
    }
    return jdbc.query(OWNER_QUERY + " ORDER BY a.display_name, a.id",
        (row, index) -> new Owner(row.getString("id"), row.getString("display_name")),
        store.clientCode(), store.tenantId(), store.storeId());
  }

  private Owner resolveOwner(CurrentIdentity store, Long accountId) {
    if (accountId == null) throw new IllegalArgumentException("请选择订单负责人");
    // A store administrator can retain the default without being listed as an employee.
    if (accountId.equals(store.accountId()) && store.employeeId() == null) {
      return new Owner(store.accountId().toString(), store.displayName());
    }
    return jdbc.query(OWNER_QUERY + " AND e.account_id=? FOR UPDATE",
        (row, index) -> new Owner(row.getString("id"), row.getString("display_name")),
        store.clientCode(), store.tenantId(), store.storeId(), accountId).stream().findFirst()
        .orElseThrow(() -> new IllegalArgumentException("订单负责人已不可用，请重新选择本店在职员工"));
  }

  private static String required(String value, int limit, String field) {
    String clean = Objects.toString(value, "").strip();
    if (clean.isEmpty()) throw new IllegalArgumentException("请填写" + field);
    if (clean.codePointCount(0, clean.length()) > limit) {
      throw new IllegalArgumentException(field + "最多可输入" + limit + "个字符");
    }
    return clean;
  }

  private static Contact validateContact(Contact contact) {
    if (contact == null) throw new IllegalArgumentException("请填写下单人和收货信息");
    if (contact.regionCode() == null || !contact.regionCode().matches("[0-9]{6}")) {
      throw new IllegalArgumentException("请选择收货地址");
    }
    return new Contact(required(contact.name(), 80, "下单人姓名"), required(contact.phone(), 40, "下单人联系电话"),
        required(contact.recipientName(), 80, "收货人姓名"), required(contact.recipientPhone(), 80, "收货人联系电话"),
        contact.regionCode(), required(contact.region(), 160, "收货地址"), required(contact.detail(), 500, "详细地址"));
  }

  private Customer findCustomer(CurrentIdentity store, long owner, String phone, boolean lock) {
    var matches = jdbc.query("""
        SELECT id,name FROM store_customers
        WHERE tenant_id=? AND store_id=? AND owner_account_id=? AND phone=?
        ORDER BY id LIMIT 2
        """ + (lock ? " FOR UPDATE" : ""), (row, index) -> new Customer(row.getLong("id"), row.getString("name")),
        store.tenantId(), store.storeId(), owner, phone);
    if (matches.size() > 1) {
      throw new IllegalArgumentException("该订单负责人名下有多位客户使用此联系电话，请先在客户管理中处理重复号码");
    }
    return matches.isEmpty() ? null : matches.getFirst();
  }

  @Transactional
  public CustomerCheck checkCustomer(Lookup lookup) {
    CurrentIdentity store = cashierStore(lookup.context());
    resolveOwner(store, lookup.ownerAccountId());
    DataScope.requireAccess(store, lookup.ownerAccountId());
    String phone = required(lookup.phone(), 40, "下单人联系电话");
    Customer customer = findCustomer(store, lookup.ownerAccountId(), phone, false);
    if (customer == null) return new CustomerCheck(false, null, 0);
    long count = jdbc.queryForObject("""
        SELECT COUNT(*) FROM store_sales_orders
        WHERE tenant_id=? AND store_id=? AND owner_account_id=? AND customer_id=?
        """, Long.class, store.tenantId(), store.storeId(), lookup.ownerAccountId(), customer.id());
    return new CustomerCheck(true, customer.name(), count);
  }

  // Called under the same store lock and transaction as the order, even if the cashier skipped detection.
  private long linkCustomer(CurrentIdentity store, long owner, Contact contact) {
    Customer existing = findCustomer(store, owner, contact.phone(), true);
    if (existing != null) return existing.id();
    GeneratedKeyHolder key = new GeneratedKeyHolder();
    jdbc.update(connection -> {
      var statement = connection.prepareStatement("""
          INSERT INTO store_customers
            (tenant_id,store_id,owner_account_id,created_by_account_id,name,phone,requirement,remark)
          VALUES (?,?,?,?,?,?,'','')
          """, Statement.RETURN_GENERATED_KEYS);
      statement.setLong(1, store.tenantId());
      statement.setLong(2, store.storeId());
      statement.setLong(3, owner);
      statement.setLong(4, store.accountId());
      statement.setString(5, contact.name());
      statement.setString(6, contact.phone());
      return statement;
    }, key);
    return Objects.requireNonNull(key.getKey()).longValue();
  }

  @Transactional(readOnly = true)
  public SalesCashierCatalog.Result search(String context, String keyword, String product) {
    return catalog.search(cashierStore(context), keyword, product);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Created create(Input input) {
    if (input == null) throw new IllegalArgumentException("请输入订单信息");
    permissions.requirePermission(PERMISSION + "pending.create");
    CurrentIdentity store = lockCashierStore(input.context());
    String request = input.requestId();
    if (request == null || !request.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) {
      throw new IllegalArgumentException("下单请求标识无效");
    }
    var existing = jdbc.query("""
        SELECT id,order_no FROM store_sales_orders
        WHERE tenant_id=? AND store_id=? AND created_by_account_id=? AND cashier_request_id=? FOR UPDATE
        """, (row, index) -> new Created(row.getString(1), row.getString(2)),
        store.tenantId(), store.storeId(), store.accountId(), request);
    if (!existing.isEmpty()) return existing.getFirst();
    String note = Objects.toString(input.note(), "");
    if (note.codePointCount(0, note.length()) > 200) throw new IllegalArgumentException("订单备注最多可输入200个字符");
    Map<Long, SavedLine> copied = Map.of();
    if (input.copyFrom() != null) {
      header(store, input.copyFrom(), OrderUse.COPY, true);
      copied = savedLines(input.copyFrom(), true);
    }
    List<Line> lines = resolveLines(store, input.lines(), Map.of(), copied);
    BigDecimal total = total(lines);
    Owner owner = resolveOwner(store, input.ownerAccountId());
    Contact contact = validateContact(input.contact());
    long customerId = linkCustomer(store, input.ownerAccountId(), contact);
    Created created = insertOrder(store, owner, request, note, total, customerId, contact);
    long orderId = Long.parseLong(created.id());
    saveLines(orderId, input.lines(), lines, Map.of());
    return created;
  }

  private enum OrderUse { EDIT, COPY }

  private Header header(CurrentIdentity store, long orderId, OrderUse use, boolean lock) {
    if (use == OrderUse.EDIT) {
      permissions.requirePermission(PERMISSION + "pending.view");
      permissions.requirePermission(PERMISSION + "pending.edit");
    } else {
      permissions.requirePermission(PERMISSION + "pending.create");
    }
    Header order = jdbc.query("""
        SELECT status,order_no,updated_at,owner_account_id,owner_name,customer_id,order_note,
               customer_name,customer_phone,recipient_name,recipient_phone,delivery_region_code,delivery_region,delivery_detail
        FROM store_sales_orders WHERE id=? AND tenant_id=? AND store_id=? AND (? OR status='pending')
        """ + (lock ? " FOR UPDATE" : ""), (row, index) -> new Header(row.getString("status"), row.getString("order_no"),
            row.getObject("updated_at", LocalDateTime.class), row.getLong("owner_account_id"),
            row.getString("owner_name"), row.getObject("customer_id", Long.class), row.getString("order_note"),
            new Contact(row.getString("customer_name"), row.getString("customer_phone"), row.getString("recipient_name"),
                row.getString("recipient_phone"), row.getString("delivery_region_code"), row.getString("delivery_region"),
                row.getString("delivery_detail"))), orderId, store.tenantId(), store.storeId(), use == OrderUse.COPY)
        .stream().findFirst().orElseThrow(() -> new IllegalArgumentException(
            use == OrderUse.COPY ? "订单不存在" : "订单不存在或已不在待确认状态"));
    if (use == OrderUse.COPY) {
      permissions.requirePermission(PERMISSION + order.status() + ".view");
      permissions.requirePermission(PERMISSION + order.status() + ".copy");
    }
    DataScope.requireAccess(store, order.owner());
    return order;
  }

  private Map<Long, SavedLine> savedLines(long orderId, boolean lock) {
    Map<Long, SavedLine> lines = new LinkedHashMap<>();
    jdbc.query("""
        SELECT id,source_type,source_product_id,source_sku_id,sku,product_name,specification,image_url,image_id,
               unit_price,quantity,customized,manual_entry,
               (cancelled_quantity+reserved_quantity+shipped_quantity>0
                 OR COALESCE(service_status,'not_started')<>'not_started') AS fulfilled
        FROM store_sales_order_lines WHERE order_id=? ORDER BY id
        """ + (lock ? " FOR UPDATE" : ""), row -> {
          long id = row.getLong("id");
          ProductKey key = row.getObject("source_product_id") == null ? null
              : new ProductKey(row.getString("source_type"), row.getLong("source_product_id"));
          Line line = new Line(key, row.getObject("source_sku_id", Long.class), row.getString("sku"),
              row.getString("product_name"), row.getString("specification"), row.getString("image_url"),
              row.getObject("image_id", Long.class), row.getBigDecimal("unit_price").movePointRight(2).longValueExact(),
              row.getInt("quantity"), row.getBoolean("customized"));
          lines.put(id, new SavedLine(id, line, row.getBoolean("manual_entry"), row.getBoolean("fulfilled")));
        }, orderId);
    return lines;
  }

  @Transactional(readOnly = true)
  public EditOrder edit(String context, long orderId) {
    CurrentIdentity store = cashierStore(context);
    Header order = header(store, orderId, OrderUse.EDIT, false);
    return new EditOrder(Long.toString(orderId), order.number(), order.version().toString(),
        Long.toString(order.owner()), order.ownerName(), order.note(), order.contact(),
        cashierLines(store, orderId, false));
  }

  @Transactional(readOnly = true)
  public EditOrder copy(String context, long orderId) {
    CurrentIdentity store = cashierStore(context);
    Header order = header(store, orderId, OrderUse.COPY, false);
    var lines = cashierLines(store, orderId, true);
    boolean ownerValid = (store.employeeId() == null && store.accountId().equals(order.owner()))
        || !jdbc.queryForList(OWNER_QUERY + " AND e.account_id=?", store.clientCode(), store.tenantId(),
            store.storeId(), order.owner()).isEmpty();
    return new EditOrder(Long.toString(orderId), order.number(), order.version().toString(),
        ownerValid ? Long.toString(order.owner()) : "", ownerValid ? order.ownerName() : "", "", order.contact(), lines);
  }

  private List<EditLine> cashierLines(CurrentIdentity store, long orderId, boolean copy) {
    var saved = savedLines(orderId, false).values();
    var keys = new LinkedHashSet<ProductKey>();
    for (var item : saved) {
      var key = item.line().product();
      if (key != null && (copy || item.line().sku() != null)) keys.add(key);
    }
    var products = catalog.selections(store, keys);
    return saved.stream().map(item -> {
      var key = item.line().product();
      var product = key == null ? null : products.get(key.value());
      var spec = product == null ? null : product.specs().get(item.spec());
      // Editing keeps the sale snapshot. Only the quantity control uses current inventory.
      var original = item.forEdit(spec != null && spec.stock() != null && product.unavailable() == null ? spec : null);
      if (!copy || spec == null) return original;
      String image = original.product().startsWith("service:") && product.unavailable() != null ? original.imageUrl() : product.imageUrl();
      return new EditLine(original.lineId(), original.product(), original.spec(), product.name(), spec.description(),
          image, spec.cents() == null ? original.cents() : spec.cents(), original.quantity(), original.customized(), false,
          spec.specImageUrl(), original.stock(), original.allowOversell());
    }).toList();
  }

  @Transactional(readOnly = true)
  public Map<String, Issue> check(Check input) {
    permissions.requirePermission(PERMISSION + "pending.create");
    CurrentIdentity store = cashierStore(input.context());
    if (input.lines() == null) throw new IllegalArgumentException("订单商品无效");
    var keys = new LinkedHashSet<ProductKey>();
    for (var line : input.lines()) {
      if (line == null || line.spec() == null || line.quantity() == null || line.quantity() < 1) {
        throw new IllegalArgumentException("订单商品无效");
      }
      keys.add(ProductKey.parse(line.product()));
    }
    var products = catalog.selections(store, keys);
    Map<String, Issue> issues = new LinkedHashMap<>();
    for (var line : input.lines()) {
      Issue issue = issue(line, products.get(line.product()));
      if (issue != null) issues.put(line.spec(), issue);
    }
    return issues;
  }

  private static Issue issue(LineInput line, SalesCashierCatalog.Selection product) {
    boolean service = line.product().startsWith("service:");
    if (product == null) return new Issue(service ? "服务已删除" : "该商品已彻底删除", null, true, null);
    if (product.unavailable() != null) return new Issue(product.unavailable(), null, product.deleted(), null);
    var spec = product.specs().get(line.spec());
    if (spec == null) return new Issue(service ? "服务已删除" : "该规格已删除", null, true, null);
    if (spec.price() == null) return new Issue("未设置销售价");
    if (spec.cents() == null) return new Issue("销售价异常");
    if (!service && !spec.allowOversell() && (spec.stock() == null || spec.stock() <= 0)) return new Issue("暂无库存", 0, false, null);
    Change update = change(line, product.name(), spec.description(), product.imageUrl(), spec.specImageUrl(),
        spec.cents(), spec.stock(), spec.allowOversell());
    if (!service && !spec.allowOversell() && line.quantity() > spec.stock()) {
      return new Issue("库存不足，当前库存仅 " + spec.stock() + " 件", spec.stock(), false, update);
    }
    return update == null ? null : new Issue(update.reason(), null, false, update);
  }

  private static Change change(LineInput line, String name, String specification, String image, String specImage,
                               Long cents, Integer stock, boolean allowOversell) {
    List<String> fields = new ArrayList<>();
    Shown shown = line.shown();
    if (shown != null && stock != null) {
      String before = shown.specImageUrl() != null ? shown.specImageUrl() : shown.imageUrl();
      boolean pictureChanged = !Objects.equals(before, specImage != null ? specImage : image);
      boolean specPicture = shown.specImageUrl() != null || specImage != null;
      if (!Objects.equals(shown.name(), name)) fields.add("商品名称");
      if (pictureChanged && !specPicture) fields.add("商品图片");
      if (!Objects.equals(shown.specification(), specification)) fields.add("规格信息");
      if (pictureChanged && specPicture) fields.add("规格图片");
    }
    if (!cents.equals(line.cents())) fields.add("价格");
    return fields.isEmpty() ? null : new Change(String.join("、", fields) + "有更新", name, specification,
        image, specImage, cents, stock, allowOversell);
  }

  private long customerForOrderEdit(CurrentIdentity store, Header order, long owner, Contact contact) {
    // Compare with the order snapshot. The customer profile may have been corrected independently.
    if (order.customer() == null || owner != order.owner() || !contact.phone().equals(order.contact().phone())) {
      return linkCustomer(store, owner, contact);
    }
    if (jdbc.queryForList("""
        SELECT id FROM store_customers WHERE id=? AND tenant_id=? AND store_id=? AND owner_account_id=? FOR UPDATE
        """, Long.class, order.customer(), store.tenantId(), store.storeId(), order.owner()).isEmpty()) {
      throw new IllegalArgumentException("关联客户的负责人已变化，请核对客户资料");
    }
    return order.customer();
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Created update(long orderId, EditInput input) {
    if (input == null) throw new IllegalArgumentException("请输入订单信息");
    CurrentIdentity store = lockCashierStore(input.context());
    Header order = header(store, orderId, OrderUse.EDIT, true);
    if (!order.version().toString().equals(input.version())) {
      throw new IllegalArgumentException("订单已变化，请重新打开订单");
    }
    if (input.ownerAccountId() == null) throw new IllegalArgumentException("请选择订单负责人");
    long owner = input.ownerAccountId();
    String ownerName = order.ownerName();
    if (owner != order.owner()) {
      permissions.requirePermission(PERMISSION + "pending.terms");
      ownerName = resolveOwner(store, owner).name();
    }
    String note = Objects.toString(input.note(), "");
    if (note.codePointCount(0, note.length()) > 200) throw new IllegalArgumentException("订单备注最多可输入200个字符");
    Contact contact = validateContact(input.contact());
    Map<Long, SavedLine> saved = savedLines(orderId, true);
    List<Line> lines = resolveLines(store, input.lines(), saved, Map.of());
    BigDecimal total = total(lines);
    long customerId = customerForOrderEdit(store, order, owner, contact);
    jdbc.update("""
        UPDATE store_sales_orders SET owner_account_id=?,owner_name=?,total_amount=?,order_note=?,
          customer_id=?,customer_name=?,customer_phone=?,
          recipient_name=?,recipient_phone=?,delivery_region_code=?,delivery_region=?,delivery_detail=?,
          updated_at=GREATEST(CURRENT_TIMESTAMP(3), TIMESTAMPADD(MICROSECOND,1000,updated_at))
        WHERE id=? AND tenant_id=? AND store_id=? AND status='pending'
        """, owner, ownerName, total, note, customerId, contact.name(), contact.phone(), contact.recipientName(), contact.recipientPhone(),
        contact.regionCode(), contact.region(), contact.detail(), orderId, store.tenantId(), store.storeId());
    saveLines(orderId, input.lines(), lines, saved);
    return new Created(Long.toString(orderId), order.number());
  }

  private void saveLines(long orderId, List<LineInput> inputs, List<Line> lines, Map<Long, SavedLine> saved) {
    Set<Long> retained = new LinkedHashSet<>();
    Map<String, Long> images = new LinkedHashMap<>();
    for (int position = 0; position < lines.size(); position++) {
      Line line = lines.get(position);
      Long lineId = inputs.get(position).lineId();
      if (lineId != null) {
        retained.add(lineId);
        if (line.imageId() != null) images.put("line-" + position, line.imageId());
        jdbc.update("""
            UPDATE store_sales_order_lines SET quantity=?,line_amount=?,customized=? WHERE id=? AND order_id=?
            """, line.quantity(), BigDecimal.valueOf(line.amount(), 2), line.customized(), lineId, orderId);
        continue;
      }
      ProductKey product = line.product();
      String image = line.imageUrl();
      if (line.imageId() != null) {
        images.put("line-" + position, line.imageId());
        image = "/api/store/sales-orders/" + orderId + "/images/" + line.imageId();
      }
      jdbc.update("""
          INSERT INTO store_sales_order_lines
            (order_id,sku,product_name,specification,image_url,unit_price,line_amount,quantity,
             source_type,source_product_id,source_sku_id,image_id,manual_entry,customized)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
          """, orderId, line.code(), line.name(), line.specification(), image, BigDecimal.valueOf(line.cents(), 2),
          BigDecimal.valueOf(line.amount(), 2), line.quantity(), product == null ? null : product.type(),
          product == null ? null : product.id(), line.sku(), line.imageId(), product == null, line.customized());
    }
    for (SavedLine old : saved.values()) {
      if (retained.contains(old.id())) continue;
      if (old.fulfilled()) throw new IllegalArgumentException("已有履约记录的商品不能移除");
      jdbc.update("DELETE FROM store_sales_order_lines WHERE order_id=? AND id=?", orderId, old.id());
    }
    if (!images.isEmpty() || saved.values().stream().anyMatch(item -> item.line().imageId() != null)) {
      references.replace(IMAGE_DOMAIN, orderId, images);
    }
  }

  private List<Line> resolveLines(CurrentIdentity store, List<LineInput> inputs, Map<Long, SavedLine> saved,
                                  Map<Long, SavedLine> copied) {
    if (inputs == null || inputs.isEmpty()) throw new IllegalArgumentException("请选择商品后再下单");
    var keys = new LinkedHashSet<ProductKey>();
    for (LineInput input : inputs) {
      if (input == null) throw new IllegalArgumentException("订单商品无效");
      if (input.copiedLineId() != null && (input.lineId() != null || input.product() != null
          || input.imageId() != null || !copied.containsKey(input.copiedLineId()))) {
        throw new IllegalArgumentException("复制的订单商品无效，请重新打开订单");
      }
      if (input.lineId() != null && !saved.containsKey(input.lineId())) {
        throw new IllegalArgumentException("订单商品不存在，请重新打开订单");
      }
      if (input.product() != null && (input.lineId() == null || input.quantity() != null
          && input.quantity() > saved.get(input.lineId()).line().quantity())) {
        keys.add(ProductKey.parse(input.product()));
      }
    }
    var available = catalog.orderableProducts(store, keys);
    List<Line> resolved = new ArrayList<>();
    Set<String> specs = new LinkedHashSet<>();
    Set<String> names = new LinkedHashSet<>();
    Set<Long> retained = new LinkedHashSet<>();
    Set<Long> manualImages = new LinkedHashSet<>();
    for (LineInput input : inputs) {
      Integer quantity = input.quantity();
      Long cents = input.cents();
      if (quantity == null || quantity < 1) throw new IllegalArgumentException("请选择正确的商品数量");
      if (cents == null || cents < 0 || cents > SalesCashierCatalog.MAX_CENTS) {
        throw new IllegalArgumentException("请输入有效的商品单价");
      }
      Line line;
      if (input.lineId() != null) {
        SavedLine original = saved.get(input.lineId());
        Line old = original.line();
        if (!retained.add(original.id()) || !Objects.equals(input.spec(), original.spec())
            || !Objects.equals(input.product(), old.product() == null ? null : old.product().value())
            || cents != old.cents() || (original.spec() != null && !specs.add(original.spec()))) {
          throw new IllegalArgumentException("原订单商品或价格不一致，请重新打开订单");
        }
        if (quantity != old.quantity() && (original.fulfilled() || (!original.manual() && old.sku() == null))) {
          throw new IllegalArgumentException("该订单商品不能修改数量");
        }
        // Existing quantities keep the original sale snapshot, even after a catalog change.
        if (quantity > old.quantity() && old.product() != null) {
          var product = available.get(input.product());
          if (product == null || product.specs().stream().noneMatch(spec -> spec.id().equals(input.spec())
              && (spec.allowOversell() || spec.stock() != null && spec.stock() >= quantity))) {
            throw new IllegalArgumentException(old.name() + " 的数量超过当前可售数量");
          }
        }
        line = new Line(old.product(), old.sku(), old.code(), old.name(), old.specification(),
            old.imageUrl(), old.imageId(), old.cents(), quantity, input.customized());
      } else if (input.product() == null) {
        String name = requiredText(input.name(), 200, "商品名称");
        String specification = requiredText(input.specification(), 500, "规格");
        if (names.contains(name)) throw new IllegalArgumentException("已选商品中已存在同名商品");
        Long imageId = input.imageId();
        // Only reuse an existing image through a verified manual line of the accessible source order.
        if (input.copiedLineId() != null) {
          SavedLine source = copied.get(input.copiedLineId());
          if (!source.manual() || source.line().product() != null) {
            throw new IllegalArgumentException(name + " 已不可售，请重新选择");
          }
          if (!name.equals(source.line().name()) || !specification.equals(source.line().specification())
              || cents != source.line().cents()) {
            throw new IllegalArgumentException("原订单商品已变化，请重新打开订单");
          }
          imageId = source.line().imageId();
        } else if (imageId != null) {
          requireTemporaryImage(store, imageId);
        }
        if (imageId != null && !manualImages.add(imageId)) throw new IllegalArgumentException("商品图片已被使用");
        line = new Line(null, null, "", name, specification, null, imageId, cents, quantity, input.customized());
      } else {
        var product = available.get(input.product());
        if (product == null) throw new UnavailableLine("商品已不可售，请重新选择");
        var spec = product.specs().stream().filter(item -> item.id().equals(input.spec())).findFirst()
            .orElseThrow(() -> new UnavailableLine(product.name() + " 的规格已不可售，请重新选择"));
        if (!specs.add(spec.id())) throw new IllegalArgumentException("同一规格只能加入一次");
        if (!cents.equals(spec.cents())) throw new UnavailableLine(product.name() + " 的单价已变化，请重新选择该规格");
        int allowed = spec.stock() == null ? 1 : spec.stock();
        if (!spec.allowOversell() && quantity > allowed) throw new UnavailableLine(product.name() + " 的数量超过当前可售数量");
        if (input.shown() != null && saved.isEmpty() && change(input, product.name(), spec.description(),
            product.imageUrl(), spec.specImageUrl(), spec.cents(), spec.stock(), spec.allowOversell()) != null) {
          throw new UnavailableLine(product.name() + " 的商品信息有更新");
        }
        var key = ProductKey.parse(product.id());
        Long sku = spec.stock() == null ? null : Long.valueOf(spec.id().substring(spec.id().lastIndexOf(':') + 1));
        line = new Line(key, sku, sku == null ? product.displayId() : sku.toString(), product.name(),
            spec.description(), product.imageUrl(), product.imageId(), cents, quantity, input.customized());
      }
      names.add(line.name().strip());
      resolved.add(line);
    }
    return resolved;
  }

  private static String requiredText(String value, int max, String field) {
    String text = Objects.toString(value, "").strip();
    if (text.isEmpty()) throw new IllegalArgumentException("请输入" + field);
    if (text.codePointCount(0, text.length()) > max) throw new IllegalArgumentException(field + "最多可输入" + max + "个字符");
    return text;
  }

  private static BigDecimal total(List<Line> lines) {
    long cents = 0;
    for (Line line : lines) {
      cents += line.amount();
      if (cents > SalesCashierCatalog.MAX_CENTS) throw new IllegalArgumentException("订单总价超出可保存范围");
    }
    return BigDecimal.valueOf(cents, 2);
  }

  private Created insertOrder(CurrentIdentity store, Owner owner, String request, String note, BigDecimal total,
      long customerId, Contact contact) {
    Instant time = Instant.now();
    LocalDateTime at = LocalDateTime.ofInstant(time, STORE_ZONE);
    for (int attempt = 0; attempt < 32; attempt++) {
      String number = "XS" + Instant.now().getEpochSecond()
          + String.format(Locale.ROOT, "%03d", ThreadLocalRandom.current().nextInt(1000));
      GeneratedKeyHolder key = new GeneratedKeyHolder();
      try {
        jdbc.update(connection -> {
          var statement = connection.prepareStatement("""
              INSERT INTO store_sales_orders
                (tenant_id,store_id,order_no,status,owner_account_id,owner_name,created_by_account_id,creator_name,
                 total_amount,created_at,updated_at,status_at,order_note,cashier_request_id,
                 customer_id,customer_name,customer_phone,recipient_name,recipient_phone,
                 delivery_region_code,delivery_region,delivery_detail)
              VALUES (?,?,?,'pending',?,?,?,?,?,?,?,?,?,?, ?,?,?,?,?,?,?,?)
              """, Statement.RETURN_GENERATED_KEYS);
          int parameter = 0;
          for (Object value : List.of(store.tenantId(), store.storeId(), number, Long.valueOf(owner.id()),
              owner.name(), store.accountId(), store.displayName(), total, at, at, at, note, request,
              customerId, contact.name(), contact.phone(), contact.recipientName(), contact.recipientPhone(),
              contact.regionCode(), contact.region(), contact.detail())) {
            statement.setObject(++parameter, value);
          }
          return statement;
        }, key);
        return new Created(Objects.requireNonNull(key.getKey()).toString(), number);
      } catch (DuplicateKeyException collision) {
        // The store is locked and this request ID has already been checked. Only the global order number can collide.
      }
    }
    throw new IllegalArgumentException("暂时无法生成订单编号，请稍后重试");
  }

  @Transactional
  public long uploadImage(String context, MultipartFile file) {
    lockCashierStore(context);
    return media.uploadStoreOrderImage(file).id();
  }

  @Transactional
  public void releaseImage(String context, long id) {
    requireTemporaryImage(lockCashierStore(context), id);
    cleanup.enqueueAfterCommit(List.of(id), "取消订单商品图片上传");
  }

  private void requireTemporaryImage(CurrentIdentity store, long id) {
    MediaAsset image = media.requireAvailableForUpdate(id);
    if (!IMAGE_ACCESS.equals(image.getAccessLevel()) || !"image".equals(image.getMediaType())
        || !"temporary".equals(image.getStatus()) || !Objects.equals(image.getStoreId(), store.storeId())
        || !Objects.equals(image.getTenantId(), store.tenantId())
        || !Objects.equals(image.getCreatedByAccountId(), store.accountId())) {
      throw new IllegalArgumentException("商品图片不可用，请重新选择");
    }
  }

  public MediaAsset orderImage(long orderId, long imageId) {
    CurrentIdentity identity = storeIdentity();
    var order = jdbc.query("""
        SELECT o.status,o.owner_account_id FROM store_sales_orders o WHERE o.id=? AND o.tenant_id=? AND o.store_id=?
        AND EXISTS (SELECT 1 FROM store_sales_order_lines l WHERE l.order_id=o.id AND l.image_id=?)
        """, (row, index) -> new ImageOrder(row.getString(1), row.getLong(2)),
        orderId, identity.tenantId(), identity.storeId(), imageId).stream().findFirst()
        .orElseThrow(() -> new IllegalArgumentException("订单图片不存在"));
    permissions.requirePermission(PERMISSION + order.status() + ".view");
    DataScope.requireAccess(identity, order.owner());
    return media.requireAvailable(imageId);
  }

  public MediaAsset catalogImage(long serviceId, long imageId) {
    CurrentIdentity store = storeIdentity();
    permissions.requireAnyPermission(PERMISSION + "pending.create", PERMISSION + "pending.edit");
    if (!Boolean.TRUE.equals(jdbc.queryForObject("""
        SELECT EXISTS(SELECT 1 FROM store_services WHERE id=? AND tenant_id=? AND store_id=?
          AND enabled AND deleted_at IS NULL AND image_id=?)
        """, Boolean.class, serviceId, store.tenantId(), store.storeId(), imageId))) {
      throw new IllegalArgumentException("服务主图不存在");
    }
    return media.requireAvailable(imageId);
  }
}

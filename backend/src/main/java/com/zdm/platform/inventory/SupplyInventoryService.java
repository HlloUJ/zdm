package com.zdm.platform.inventory;

import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SupplyInventoryService {
  private final NamedParameterJdbcTemplate jdbc;
  private final PermissionGuard guard;
  private final MediaAssetService media;
  private final InventoryDirectory directory;

  public SupplyInventoryService(NamedParameterJdbcTemplate jdbc, PermissionGuard guard,
      MediaAssetService media, InventoryDirectory directory) {
    this.jdbc = jdbc;
    this.guard = guard;
    this.media = media;
    this.directory = directory;
  }

  record Product(long id, long productId, String name, String label, Long photo, long revision) {}
  record Balance(long id, long skuId, InventoryDirectory.Site site, String providerKey,
                 String provider, int quantity, int locked) {}
  record Hold(long balanceId, String number, String store, String responsible, String phone, int quantity) {}
  record Change(long id, String action, String warehouse, int before, int after, String provider,
                Integer purchaseQuantity, Boolean purchasedBefore, Integer receiptPurchasedQuantity,
                String target, int targetBefore, int targetAfter, String note, String operator, long time) {}
  record Page<T>(List<T> records, long total, int page) {}
  record Snapshot(Page<Product> products, Map<Long, String> photos, List<Balance> balances,
                  List<Hold> holds, InventoryDirectory.Options directory) {}

  enum Kind {
    FINISHED("finished", "finished-stock"), ACCESSORY("accessory", "accessory");
    final String key;
    final String prefix;
    Kind(String key, String module) {
      this.key = key;
      prefix = "supply-chain." + module + "-inventory.";
    }
    String products() { return key + "_products"; }
    String variants() { return key + "_product_variants"; }
    String parent() { return key + "_product_id"; }
    String join() {
      return " FROM " + products() + " p JOIN " + variants() + " v ON v." + parent()
          + "=p.id AND v.spec_deleted=FALSE ";
    }
  }

  Kind authorize(String resource, String action) {
    var identity = guard.identity();
    if (!"supply-chain".equals(identity.clientCode()) || identity.tenantId() != null
        || identity.storeId() != null || identity.accountId() == null) {
      throw new AccessDeniedException("仅供应链端可管理库存");
    }
    var kind = switch (resource) {
      case "finished" -> Kind.FINISHED;
      case "accessory" -> Kind.ACCESSORY;
      default -> throw new AccessDeniedException("无权访问库存");
    };
    guard.requireDataPermission();
    guard.requirePermission(kind.prefix + "view");
    guard.requirePermission(kind.prefix + action);
    return kind;
  }

  private static final String SCOPE = """
      p.source_status NOT IN ('purged','recycle') AND (:allData OR p.created_by_account_id=:owner)
      """;

  MapSqlParameterSource params(Kind kind) {
    var identity = guard.identity();
    return new MapSqlParameterSource("kind", kind.key).addValue("owner", identity.accountId())
        .addValue("allData", DataScope.isAll(identity));
  }

  private static final String COLUMNS = """
      SELECT v.id,p.id AS product,p.name,v.variant_label,p.main_image_media_id,
        COALESCE((SELECT MAX(c.id) FROM supply_inventory_changes c
          WHERE c.product_kind=:kind AND c.sku_id=v.id),0) AS revision
      """;

  private static int paginate(MapSqlParameterSource params, long total, int page, int size) {
    int limit = Math.clamp(size, 1, 50);
    int current = Math.clamp(page, 1, (int) Math.max(1, Math.ceilDiv(total, limit)));
    params.addValue("offset", (current - 1L) * limit).addValue("size", limit);
    return current;
  }

  private List<Product> products(String sql, MapSqlParameterSource params) {
    return jdbc.query(COLUMNS + sql, params, (r, i) -> new Product(r.getLong(1), r.getLong(2),
        r.getString(3), r.getString(4), r.getObject(5, Long.class), r.getLong(6)));
  }

  Product requireProduct(Kind kind, long sku, boolean lock) {
    var args = params(kind).addValue("sku", sku);
    if (lock) {
      // Match catalog editing's parent -> SKU lock order. Recheck scope and existence under lock.
      var locked = jdbc.queryForList("SELECT p.id FROM " + kind.products() + " p WHERE " + SCOPE
          + " AND p.id=(SELECT " + kind.parent() + " FROM " + kind.variants() + " WHERE id=:sku) FOR UPDATE",
          args, Long.class);
      if (locked.isEmpty()) throw unavailable();
    }
    return products(kind.join() + " WHERE " + SCOPE + " AND v.id=:sku" + (lock ? " FOR UPDATE" : ""), args)
        .stream().findFirst().orElseThrow(SupplyInventoryService::unavailable);
  }

  private static OperationBlockedException unavailable() {
    return new OperationBlockedException("商品规格不存在或已不可操作，请刷新后重试");
  }

  @Transactional(readOnly = true)
  public Snapshot list(String resource, String keyword, int page, int pageSize) {
    Kind kind = authorize(resource, "view");
    var args = params(kind).addValue("text", keyword);
    String sql = kind.join() + " WHERE " + SCOPE + (keyword.isBlank() ? "" : """
        AND (LOCATE(:text,p.name)>0 OR LOCATE(:text,CAST(p.id AS CHAR))>0 OR LOCATE(:text,CAST(v.id AS CHAR))>0)
        """);
    long total = jdbc.queryForObject("SELECT COUNT(*)" + sql, args, Long.class);
    int current = paginate(args, total, page, pageSize);
    var records = products(sql + " ORDER BY p.created_at DESC,p.id DESC,v.id DESC LIMIT :size OFFSET :offset", args);
    return snapshot(kind, new Page<>(records, total, current), false, false);
  }

  @Transactional(readOnly = true)
  public Snapshot detail(String resource, long sku, boolean receipt) {
    Kind kind = authorize(resource, receipt ? "inbound" : "detail");
    Product product = requireProduct(kind, sku, false);
    return snapshot(kind, new Page<>(List.of(product), 1, 1),
        !receipt && guard.hasPermission(kind.prefix + "orders"),
        receipt || guard.hasPermission(kind.prefix + "transfer") || guard.hasPermission(kind.prefix + "inbound")
            || guard.hasPermission(kind.prefix + "purchase-change"));
  }

  private Snapshot snapshot(Kind kind, Page<Product> page, boolean showOrders, boolean showOptions) {
    var ids = page.records.stream().map(Product::id).toList();
    var balances = balances(kind, ids);
    var holds = !showOrders || balances.isEmpty() ? List.<Hold>of() : jdbc.query("""
        SELECT balance_id,order_no,order_store,responsible,phone,quantity FROM supply_inventory_holds
        WHERE balance_id IN (:ids) ORDER BY id DESC
        """, Map.of("ids", balances.stream().map(Balance::id).toList()),
        (r, i) -> new Hold(r.getLong(1), r.getString(2), r.getString(3), r.getString(4), r.getString(5), r.getInt(6)));
    var photos = media.publicUrls(page.records.stream().map(Product::photo).filter(java.util.Objects::nonNull).toList());
    return new Snapshot(page, photos, balances, holds, showOptions ? directory.load(guard.identity()) : null);
  }

  List<Balance> balances(Kind kind, List<Long> skus) {
    if (skus.isEmpty()) return List.of();
    return jdbc.query("""
        SELECT b.*,COALESCE((SELECT SUM(h.quantity) FROM supply_inventory_holds h
              WHERE h.balance_id=b.id),0) AS held
        FROM supply_inventory_balances b WHERE product_kind=:kind AND sku_id IN (:skus) ORDER BY b.id
        """, Map.of("kind", kind.key, "skus", skus),
        (r, i) -> new Balance(r.getLong("id"), r.getLong("sku_id"),
            new InventoryDirectory.Site(r.getString("site_ref"), r.getString("place"), r.getString("custodian"),
                r.getString("site_name"), r.getString("site_address"), r.getString("contact_name"), r.getString("contact_phone")),
            r.getString("provider_ref"), r.getString("provider_name"), r.getInt("quantity"), r.getInt("held")));
  }

  @Transactional(readOnly = true)
  public Page<Change> history(String resource, long sku, String action, LocalDate start, LocalDate end,
      int page, int pageSize) {
    Kind kind = authorize(resource, "history");
    guard.requirePermission(kind.prefix + "detail");
    requireProduct(kind, sku, false);
    var args = params(kind).addValue("sku", sku).addValue("action", action);
    String sql = " FROM supply_inventory_changes WHERE product_kind=:kind AND sku_id=:sku"
        + (action.isBlank() ? "" : " AND action=:action");
    if (start != null) {
      sql += " AND operated_at>=:start";
      args.addValue("start", start.atStartOfDay().minusHours(8));
    }
    if (end != null) {
      sql += " AND operated_at<:end";
      args.addValue("end", end.plusDays(1).atStartOfDay().minusHours(8));
    }
    long total = jdbc.queryForObject("SELECT COUNT(*)" + sql, args, Long.class);
    int current = paginate(args, total, page, pageSize);
    var rows = jdbc.query("SELECT *" + sql + " ORDER BY id DESC LIMIT :size OFFSET :offset", args,
        (r, i) -> new Change(r.getLong("id"), r.getString("action"), r.getString("site_name"),
            r.getInt("site_before"), r.getInt("site_after"), r.getString("provider_name"),
            r.getObject("purchase_quantity", Integer.class), r.getObject("purchased_before", Boolean.class),
            r.getObject("receipt_purchased_quantity", Integer.class),
            r.getString("target_name"), r.getInt("target_before"), r.getInt("target_after"),
            r.getString("note"), r.getString("operator_name"),
            r.getObject("operated_at", LocalDateTime.class).toInstant(ZoneOffset.UTC).toEpochMilli()));
    return new Page<>(rows, total, current);
  }
}

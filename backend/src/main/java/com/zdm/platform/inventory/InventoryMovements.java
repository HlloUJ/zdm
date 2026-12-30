package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.inventory.InventoryDirectory.Options;
import com.zdm.platform.inventory.InventoryDirectory.Site;
import com.zdm.platform.inventory.SupplyInventoryService.Balance;
import com.zdm.platform.inventory.SupplyInventoryService.Kind;
import com.zdm.platform.security.PermissionGuard;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class InventoryMovements {
  record Line(Long balanceId, String siteRef, String custodian, String address, Boolean purchased,
              String providerKey, JsonNode quantity, String note) {}
  record Command(Long revision, String action, List<Line> lines) {}
  record Result(long total, long available) {}
  private final SupplyInventoryService inventory;
  private final InventoryDirectory directory;
  private final PermissionGuard guard;
  private final JdbcTemplate jdbc;

  public InventoryMovements(SupplyInventoryService inventory, InventoryDirectory directory,
      PermissionGuard guard, JdbcTemplate jdbc) {
    this.inventory = inventory;
    this.directory = directory;
    this.guard = guard;
    this.jdbc = jdbc;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Result save(String resource, long sku, Command command) {
    String permission = switch (Objects.toString(command.action, "")) {
      case "入库" -> "inbound";
      case "出库" -> "outbound";
      case "调拨" -> "transfer";
      case "盘点" -> "count";
      case "购买变更" -> "purchase-change";
      default -> throw new IllegalArgumentException("请选择库存操作");
    };
    Kind kind = inventory.authorize(resource, permission);
    boolean receipt = command.action.equals("入库");
    if (!receipt) guard.requirePermission(kind.prefix + "detail");
    boolean dispatch = command.action.equals("出库") || command.action.equals("调拨");
    if (command.lines == null || command.lines.isEmpty() || (!receipt && !dispatch && command.lines.size() != 1)) {
      throw new IllegalArgumentException("请核对库存明细");
    }
    var product = inventory.requireProduct(kind, sku, true);
    if (!Objects.equals(command.revision, product.revision())) {
      throw new OperationBlockedException("库存已变化，请刷新后重试");
    }
    var options = receipt || command.action.equals("调拨") ? directory.load(guard.identity()) : null;
    var entries = inventory.balances(kind, List.of(sku));
    var sources = new LinkedHashMap<Long, Balance>();
    for (var entry : entries) sources.put(entry.id(), entry);
    validateLines(command, sources, options, dispatch);
    var seen = new HashSet<String>();
    var receipts = new LinkedHashMap<String, List<ReceiptPart>>();
    for (var line : command.lines) {
      int quantity = line.quantity.intValue();
      String note = Objects.toString(line.note, "").strip();
      if (note.length() > 200) throw new IllegalArgumentException("备注最多 200 个字符");
      if (receipt) {
        var site = options.destination(line.siteRef);
        if (line.purchased == null || (line.purchased && !Objects.toString(line.providerKey, "").isEmpty())) {
          throw new IllegalArgumentException("请核对购买状态");
        }
        var party = line.purchased ? new InventoryDirectory.Party("", "", "") : options.provider(line.providerKey);
        if (!seen.add(site.ref() + "/" + line.purchased)) throw new IllegalArgumentException("请勿重复填写同一地点的入库数量");
        var target = ensure(kind, sku, site, party.key(), party.name());
        var part = new ReceiptPart(adjust(kind, sku, target, quantity), note);
        receipts.computeIfAbsent(site.ref(), key -> new ArrayList<>(2)).add(part);
      } else {
        var source = sources.get(line.balanceId);
        if (command.action.equals("购买变更")) {
          changePurchase(kind, sku, source, line, quantity, note);
          continue;
        }
        boolean count = command.action.equals("盘点");
        var from = adjust(kind, sku, source, count ? quantity - source.quantity() : -quantity);
        Leg to = null;
        if (command.action.equals("调拨")) {
          var site = options.destination(line.siteRef);
          var target = ensure(kind, sku, site, source.providerKey(), source.provider());
          to = adjust(kind, sku, target, quantity);
        }
        record(kind, sku, command.action, from, to, note);
      }
    }
    for (var parts : receipts.values()) recordReceipt(kind, sku, parts);
    var balances = inventory.balances(kind, List.of(sku));
    long total = balances.stream().mapToLong(Balance::quantity).sum();
    long held = balances.stream().mapToLong(Balance::locked).sum();
    if (receipt || command.action.equals("盘点") || command.action.equals("出库")) {
      syncCatalog(kind, product.productId(), sku, total);
    }
    return new Result(total, total - held);
  }

  private record ReceiptPart(Leg leg, String note) {}

  // At most one part per purchase state. Use the actual adjustment order for the site totals.
  private void recordReceipt(Kind kind, long sku, List<ReceiptPart> parts) {
    var first = parts.getFirst();
    if (parts.size() == 1) {
      record(kind, sku, "入库", first.leg, null, first.note);
      return;
    }
    var last = parts.getLast();
    boolean paidFirst = first.leg.entry.providerKey().isEmpty();
    var paid = paidFirst ? first.leg : last.leg;
    var unpaid = paidFirst ? last.leg : first.leg;
    String note = first.note.isEmpty() ? last.note : first.note;
    if (!last.note.isEmpty() && !last.note.equals(note)) note += "\n" + last.note;
    var actor = guard.identity();
    jdbc.update("""
        INSERT INTO supply_inventory_changes(product_kind,sku_id,balance_id,action,provider_name,site_name,
          site_before,site_after,receipt_purchased_balance_id,receipt_purchased_quantity,
          note,operator_account_id,operator_name,operated_at)
        VALUES(?,?,?,'入库',?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))
        """, kind.key, sku, unpaid.entry.id(), unpaid.entry.provider(), unpaid.entry.site().name(),
        first.leg.before, last.leg.after, paid.entry.id(), paid.after - paid.before,
        note, actor.accountId(), actor.displayName());
  }

  private void changePurchase(Kind kind, long sku, Balance source, Line line, int quantity, String note) {
    if (line.siteRef != null || line.custodian != null || line.address != null || line.purchased != null) {
      throw new IllegalArgumentException("购买变更不能指定其他地点或购买方向");
    }
    if (quantity > source.quantity()) throw new OperationBlockedException("本次最多可变更 " + source.quantity());
    boolean purchased = source.providerKey().isEmpty();
    if (!purchased && !Objects.toString(line.providerKey, "").isEmpty()) {
      throw new IllegalArgumentException("转为已购买无需选择供应商");
    }
    var provider = purchased ? directory.load(guard.identity()).provider(line.providerKey)
        : new InventoryDirectory.Party("", "", "");
    var target = ensure(kind, sku, source.site(), provider.key(), provider.name());
    var from = adjust(kind, sku, source, -quantity);
    var to = adjust(kind, sku, target, quantity);
    int free = Math.max(0, source.quantity() - source.locked());
    if (quantity > free) moveHolds(source.id(), target.id(), quantity - free);
    // A purchase change has one location, one unchanged location total and an unsigned quantity.
    var actor = guard.identity();
    jdbc.update("""
        INSERT INTO supply_inventory_changes(product_kind,sku_id,balance_id,target_id,action,
          purchase_quantity,purchased_before,provider_name,site_name,site_before,site_after,
          note,operator_account_id,operator_name,operated_at)
        VALUES(?,?,?,?,'购买变更',?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))
        """, kind.key, sku, source.id(), target.id(), quantity, purchased,
        purchased ? provider.name() : source.provider(), source.site().name(), from.before(), to.after(),
        note, actor.accountId(), actor.displayName());
  }

  // The order and its reserved quantity stay intact. Only the inventory allocation changes.
  private void moveHolds(long from, long to, int remainder) {
    record Hold(long id, String order, String store, String owner, String phone, int quantity) {}
    var holds = jdbc.query("""
        SELECT id,order_no,order_store,responsible,phone,quantity FROM supply_inventory_holds
        WHERE balance_id=? ORDER BY id FOR UPDATE
        """, (r, i) -> new Hold(r.getLong(1), r.getString(2), r.getString(3), r.getString(4),
            r.getString(5), r.getInt(6)), from);
    for (var hold : holds) {
      int moved = Math.min(hold.quantity(), remainder);
      jdbc.update("""
          INSERT INTO supply_inventory_holds(balance_id,order_no,order_store,responsible,phone,quantity)
          VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE quantity=quantity+?
          """, to, hold.order(), hold.store(), hold.owner(), hold.phone(), moved, moved);
      if (moved == hold.quantity()) jdbc.update("DELETE FROM supply_inventory_holds WHERE id=?", hold.id());
      else jdbc.update("UPDATE supply_inventory_holds SET quantity=quantity-? WHERE id=?", moved, hold.id());
      remainder -= moved;
      if (remainder == 0) return;
    }
    throw new OperationBlockedException("锁定库存已变化，请刷新后重试");
  }

  // Validate all routes against the opening quantities under the SKU lock. Incoming stock in
  // a reciprocal transfer must not increase what can leave the same site in this batch.
  private void validateLines(Command command, Map<Long, Balance> sources, Options options, boolean dispatch) {
    record Route(long balance, String destination) {}
    var routes = new HashSet<Route>();
    var outgoing = new LinkedHashMap<Long, Long>();
    boolean count = command.action.equals("盘点");
    for (var line : command.lines) {
      if (line == null || line.quantity == null || !line.quantity.isIntegralNumber()
          || !line.quantity.canConvertToInt() || line.quantity.intValue() < (count ? 0 : 1)) {
        throw new IllegalArgumentException(count ? "请输入非负整数" : "请输入正整数");
      }
      if (line.custodian != null || line.address != null) {
        throw new IllegalArgumentException("请从地点清单中选择");
      }
      if (command.action.equals("入库")) continue;
      var source = sources.get(line.balanceId);
      if (source == null) throw new OperationBlockedException("库存明细已变化，请刷新后重试");
      if (!dispatch) continue;
      if (line.purchased != null || line.providerKey != null || (options == null && line.siteRef != null)) {
        throw new IllegalArgumentException("请核对库存明细");
      }
      if (options != null && options.destination(line.siteRef).ref().equals(source.site().ref())) {
        throw new IllegalArgumentException("调入地点不能与调出地点相同");
      }
      if (!routes.add(new Route(source.id(), line.siteRef))) {
        throw new IllegalArgumentException("请勿重复填写同一条库存明细");
      }
      long total = outgoing.merge(source.id(), line.quantity.longValue(), Long::sum);
      if (total > source.quantity() - source.locked()) throw new OperationBlockedException("数量不能超过可售库存");
    }
  }

  private Balance ensure(Kind kind, long sku, Site site, String key, String provider) {
    jdbc.update("""
        INSERT INTO supply_inventory_balances(product_kind,sku_id,site_ref,site_name,place,custodian,
          site_address,contact_name,contact_phone,provider_ref,provider_name,quantity)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,0) ON DUPLICATE KEY UPDATE id=id
        """, kind.key, sku, site.ref(), site.name(), site.place(), site.custodian(), site.address(),
        Objects.toString(site.contact(), ""), Objects.toString(site.phone(), ""), key, provider);
    return jdbc.queryForObject("""
        SELECT id,quantity FROM supply_inventory_balances
        WHERE product_kind=? AND sku_id=? AND site_ref=? AND provider_ref=?
        """, (r, i) -> new Balance(r.getLong(1), sku, site, key, provider, r.getInt(2), 0),
        kind.key, sku, site.ref(), key);
  }

  private record Leg(Balance entry, long before, long after) {}

  private Leg adjust(Kind kind, long sku, Balance entry, int delta) {
    long before = jdbc.queryForObject("""
        SELECT COALESCE(SUM(quantity),0) FROM supply_inventory_balances
        WHERE product_kind=? AND sku_id=? AND site_ref=?
        """, Long.class, kind.key, sku, entry.site().ref());
    checkLimit(before + delta);
    jdbc.update("UPDATE supply_inventory_balances SET quantity=quantity+? WHERE id=?", delta, entry.id());
    return new Leg(entry, before, before + delta);
  }

  private void record(Kind kind, long sku, String action, Leg from, Leg to, String note) {
    var actor = guard.identity();
    jdbc.update("""
        INSERT INTO supply_inventory_changes(product_kind,sku_id,balance_id,action,provider_name,site_name,
          site_before,site_after,target_id,target_name,target_before,target_after,note,
          operator_account_id,operator_name,operated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))
        """, kind.key, sku, from.entry.id(), action, from.entry.provider(), from.entry.site().name(),
        from.before, from.after, to == null ? null : to.entry.id(), to == null ? null : to.entry.site().name(),
        to == null ? null : to.before, to == null ? null : to.after, note, actor.accountId(), actor.displayName());
  }

  private void checkLimit(long value) {
    if (value < 0 || value > Integer.MAX_VALUE) throw new IllegalArgumentException("总库存超出允许范围");
  }

  // Only inventory operations write the quantity visible to existing catalog consumers.
  private void syncCatalog(Kind kind, long product, long sku, long total) {
    checkLimit(total);
    jdbc.update("UPDATE " + kind.variants() + " SET stock=?, inventory_opened=TRUE WHERE id=? AND " + kind.parent() + "=?", total, sku, product);
    long sum = jdbc.queryForObject("SELECT COALESCE(SUM(stock),0) FROM " + kind.variants()
        + " WHERE " + kind.parent() + "=? AND spec_deleted=FALSE AND inventory_opened", Long.class, product);
    checkLimit(sum);
    Integer before = jdbc.queryForObject("SELECT IF(inventory_opened,total_stock,0) FROM " + kind.products() + " WHERE id=?", Integer.class, product);
    ProductStockState.valueOf(kind.name()).changing(jdbc, product, before, (int) sum);
    jdbc.update("UPDATE " + kind.products() + " SET total_stock=?, inventory_opened=TRUE WHERE id=?", sum, product);
  }
}

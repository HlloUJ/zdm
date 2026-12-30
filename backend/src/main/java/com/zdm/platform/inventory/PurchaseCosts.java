package com.zdm.platform.inventory;

import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.media.MediaAssetService;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** An independent purchase-side projection. Never return the product's sales prices to the buyer. */
@Service
public class PurchaseCosts {
  private final NamedParameterJdbcTemplate jdbc;
  private final PermissionGuard guard;
  private final MediaAssetService media;

  public PurchaseCosts(NamedParameterJdbcTemplate jdbc, PermissionGuard guard, MediaAssetService media) {
    this.jdbc = jdbc;
    this.guard = guard;
    this.media = media;
  }

  record Row(long id, long productId, String name, String label, String serialNo,
      BigDecimal lengthMm, BigDecimal widthMm, BigDecimal thicknessMm, BigDecimal costPrice,
      long revision, String modifiedBy, LocalDateTime modifiedAt) {}
  record Page(List<Row> records, long total, long missing, int page, Map<Long, String> photos) {}
  record Edit(Long productId, Long id, BigDecimal previous, Long revision, BigDecimal costPrice) {}

  enum Kind {
    FINISHED("finished", "finished-stock"), ACCESSORY("accessory", "accessory"), SLAB("slab", "slab");

    final String key;
    final String permission;
    Kind(String key, String module) {
      this.key = key;
      this.permission = "supply-chain." + module + "-cost";
    }

    String products() { return this == SLAB ? "slab_inventory" : key + "_products"; }
    String items() { return this == SLAB ? products() : key + "_product_variants"; }
    String parent() { return key + "_product_id"; }
    String row() { return this == SLAB ? "p" : "v"; }
    String from() {
      return " FROM " + products() + " p " + (this == SLAB ? "" :
          " JOIN " + items() + " v ON v." + parent() + "=p.id AND v.spec_deleted=FALSE ");
    }

    // Same effective warehouse/selling states as the source catalog, including allowed overselling.
    String eligible() {
      return "p.source_status IN ('warehouse','selling') AND " + (this == SLAB
          ? "COALESCE(p.stock,1)<>0"
          : "p.supply_sold_out=FALSE AND ((p.inventory_opened AND p.total_stock>0) OR EXISTS (SELECT 1 FROM " + items()
            + " a WHERE a." + parent() + "=p.id AND a.spec_deleted=FALSE AND a.allow_oversell=TRUE))");
    }

    String search() {
      return " AND (LOCATE(:text,p.name)>0 OR LOCATE(:text,CAST(p.id AS CHAR))>0 OR "
          + (this == SLAB ? "LOCATE(:text,p.serial_no)>0 OR LOCATE(:text,p.block_no)>0"
                          : "LOCATE(:text,CAST(v.id AS CHAR))>0") + ")";
    }
  }

  private Kind authorize(String resource, boolean write) {
    var kind = switch (resource) {
      case "finished" -> Kind.FINISHED;
      case "accessory" -> Kind.ACCESSORY;
      case "slab" -> Kind.SLAB;
      default -> throw new AccessDeniedException("无权访问采购成本");
    };
    if (!"supply-chain".equals(guard.identity().clientCode())) throw new AccessDeniedException("无权访问采购成本");
    guard.requirePermission(kind.permission + ".view");
    if (write) guard.requirePermission(kind.permission + ".save");
    guard.requireDataPermission();
    return kind;
  }

  Kind authorizeLogs(String resource) {
    var kind = authorize(resource, false);
    guard.requirePermission(kind.permission + ".operation-log.view");
    return kind;
  }

  private String scope(Kind kind, MapSqlParameterSource params) {
    var identity = guard.identity();
    if (DataScope.isAll(identity)) return kind.eligible();
    params.addValue("owner", identity.accountId());
    return kind.eligible() + " AND p.created_by_account_id=:owner";
  }

  Kind requireDetail(String resource, long productId, long id) {
    var kind = authorize(resource, false);
    var params = new MapSqlParameterSource("product", productId).addValue("item", id);
    String query = "SELECT p.id" + kind.from() + " WHERE " + scope(kind, params)
        + " AND p.id=:product AND " + kind.row() + ".id=:item";
    if (jdbc.queryForList(query, params, Long.class).isEmpty()) {
      throw new AccessDeniedException("无权查看该商品");
    }
    return kind;
  }

  @Transactional(readOnly = true)
  public Page list(String resource, String keyword, boolean missing, int page, int pageSize) {
    var kind = authorize(resource, false);
    var params = new MapSqlParameterSource("text", keyword);
    String where = " WHERE " + scope(kind, params) + (keyword.isEmpty() ? "" : kind.search());
    String cost = kind.row() + ".cost_price";
    var counts = jdbc.queryForMap("SELECT COUNT(*) AS total,COUNT(*)-COUNT(" + cost + ") AS pending"
        + kind.from() + where, params);
    long total = ((Number) counts.get("total")).longValue();
    long pending = ((Number) counts.get("pending")).longValue();
    int size = Math.clamp(pageSize, 1, 100);
    int current = Math.clamp(page, 1, (int) Math.max(1L, Math.ceilDiv(missing ? pending : total, size)));
    params.addValue("size", size).addValue("offset", (current - 1L) * size);
    String fields = kind == Kind.SLAB
        ? "NULL AS variant_label,p.serial_no,p.length_mm,p.width_mm,p.thickness_mm"
        : "v.variant_label,NULL AS serial_no,NULL AS length_mm,NULL AS width_mm,NULL AS thickness_mm";
    String sql = """
        SELECT p.id AS product_id,p.name,m.id AS photo,%1$s,
               %2$s.id AS item_id,%2$s.cost_price,%2$s.cost_revision,%2$s.cost_modified_by,%2$s.cost_modified_at
        """.formatted(fields, kind.row()) + kind.from() + """
        LEFT JOIN media_assets m ON m.id=p.main_image_media_id AND m.media_type='image'
          AND m.access_level='public' AND m.status<>'deleted'
        """ + where + (missing ? " AND " + cost + " IS NULL" : "")
        + " ORDER BY p.created_at DESC,p.id DESC" + (kind == Kind.SLAB ? "" : ",v.created_at DESC,v.id DESC")
        + " LIMIT :size OFFSET :offset";
    Map<Long, Long> covers = new TreeMap<>();
    var rows = jdbc.query(sql, params, (rs, index) -> {
      long product = rs.getLong("product_id");
      Long photo = rs.getObject("photo", Long.class);
      if (photo != null) covers.put(product, photo);
      return new Row(rs.getLong("item_id"), product, rs.getString("name"), rs.getString("variant_label"),
          rs.getString("serial_no"), rs.getBigDecimal("length_mm"), rs.getBigDecimal("width_mm"),
          rs.getBigDecimal("thickness_mm"), rs.getBigDecimal("cost_price"), rs.getLong("cost_revision"),
          rs.getString("cost_modified_by"), rs.getObject("cost_modified_at", LocalDateTime.class));
    });
    return new Page(rows, total, pending, current, publicPhotos(covers));
  }

  Map<Long, String> publicPhotos(Map<Long, Long> covers) {
    var urls = media.publicUrls(covers.values());
    Map<Long, String> photos = new TreeMap<>();
    covers.forEach((id, mediaId) -> {
      if (urls.containsKey(mediaId)) photos.put(id, urls.get(mediaId));
    });
    return photos;
  }

  @Transactional
  public int save(String resource, List<Edit> edits) {
    var kind = authorize(resource, true);
    if (edits == null || edits.isEmpty()) throw new IllegalArgumentException("请填写成本价");
    var products = new TreeMap<Long, List<Edit>>();
    var seen = new HashSet<Long>();
    for (Edit edit : edits) {
      if (edit == null || edit.productId() == null || edit.id() == null || edit.revision() == null
          || !seen.add(edit.id()) || (kind == Kind.SLAB && !edit.id().equals(edit.productId()))) {
        throw new IllegalArgumentException("请检查成本价对应的商品和规格");
      }
      var value = edit.costPrice();
      if (value == null || value.signum() < 0 || value.compareTo(new BigDecimal("1000000000")) >= 0
          || value.stripTrailingZeros().scale() > 2) {
        throw new IllegalArgumentException("请输入大于或等于0且最多两位小数的成本价");
      }
      products.computeIfAbsent(edit.productId(), unused -> new java.util.ArrayList<>()).add(edit);
    }
    var params = new MapSqlParameterSource("operator", guard.identity().displayName())
        .addValue("operatorId", guard.identity().accountId())
        .addValue("kind", kind.key).addValue("now", LocalDateTime.now(ZoneOffset.UTC));
    String eligible = scope(kind, params);
    int changed = 0;
    // Lock products in a stable order, before their SKUs, like publishing and pricing.
    for (var entry : products.entrySet()) {
      params.addValue("product", entry.getKey());
      if (jdbc.queryForList("SELECT p.id FROM " + kind.products() + " p WHERE p.id=:product AND "
          + eligible + " FOR UPDATE", params, Long.class).isEmpty()) {
        throw new OperationBlockedException("商品状态或可操作范围已变化，请刷新后重试");
      }
      for (Edit edit : entry.getValue()) {
        if (edit.previous() != null && edit.previous().compareTo(edit.costPrice()) == 0) continue;
        params.addValue("id", edit.id()).addValue("amount", edit.costPrice())
            .addValue("previous", edit.previous()).addValue("revision", edit.revision());
        String target = kind == Kind.SLAB ? "" : " AND " + kind.parent() + "=:product AND spec_deleted=FALSE";
        int written = jdbc.update("UPDATE " + kind.items()
            + " SET cost_price=:amount,cost_modified_by=:operator,cost_modified_at=:now,cost_revision=cost_revision+1"
            + " WHERE id=:id AND cost_revision=:revision AND cost_price <=> :previous" + target, params);
        if (written != 1) throw new OperationBlockedException("成本价或规格已变化，请刷新后重试");
        syncCurrentCost(kind, params);
        appendLog(kind, params);
        changed++;
      }
    }
    return changed;
  }

  // The conditional update already matched the previous amount and locked this row.
  // Take the label, owner and actual saved cost from the database, never from the client.
  private void appendLog(Kind kind, MapSqlParameterSource params) {
    String item = kind == Kind.SLAB
        ? "NULL,NULL,p.serial_no,p.length_mm,p.width_mm,p.thickness_mm"
        : "v.id,v.variant_label,NULL,NULL,NULL,NULL";
    int written = jdbc.update("""
        INSERT INTO purchase_cost_logs
          (product_kind,product_id,product_name,product_created_by_account_id,
           sku_id,variant_label,serial_no,length_mm,width_mm,thickness_mm,
           before_cost,after_cost,operator_account_id,operator_name,operated_at)
        SELECT :kind,p.id,p.name,p.created_by_account_id,%s,
               :previous,%s.cost_price,:operatorId,:operator,:now
        """.formatted(item, kind.row()) + kind.from()
        + " WHERE p.id=:product AND " + kind.row() + ".id=:id", params);
    if (written != 1) throw new OperationBlockedException("成本价操作日志保存失败，请刷新后重试");
  }

  // Readiness compares the current price records' cost copies to the source cost. Move only aligned
  // copies, never derive or modify an amount, coefficient, pricing source or historical log.
  private void syncCurrentCost(Kind kind, MapSqlParameterSource params) {
    if (params.getValue("previous") == null) return;
    if (kind == Kind.SLAB) {
      jdbc.update("UPDATE slab_prices SET cost_price=:amount,updated_at=updated_at WHERE slab_id=:id AND cost_price=:previous", params);
      return;
    }
    for (String suffix : List.of("_product_guide_prices", "_product_prices")) {
      jdbc.update("UPDATE " + kind.key + suffix + " SET cost_price=:amount,updated_at=updated_at WHERE "
          + kind.parent() + "=:product AND sku_id=:id AND cost_price=:previous", params);
    }
  }
}

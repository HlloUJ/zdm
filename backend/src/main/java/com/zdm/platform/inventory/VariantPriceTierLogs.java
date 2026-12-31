package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zdm.platform.common.StoreLevelPricingDirectory.Level;
import com.zdm.platform.inventory.CatalogSpecChanges.Kind;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

/** One log per affected product and level, with the sales columns as they were at the time. */
@Service
class VariantPriceTierLogs {
  private final JdbcTemplate jdbc;
  private final NamedParameterJdbcTemplate named;
  private final ObjectMapper json;
  private final FinishedOperationLogService finished;
  private final AccessoryOperationLogService accessory;

  VariantPriceTierLogs(JdbcTemplate jdbc, ObjectMapper json, FinishedOperationLogService finished,
      AccessoryOperationLogService accessory) {
    this.jdbc = jdbc;
    this.named = new NamedParameterJdbcTemplate(jdbc);
    this.json = json;
    this.finished = finished;
    this.accessory = accessory;
  }

  private record Product(long id, String name, String sku, String publisher, Long creator, String status) {}

  private static final class Snapshot {
    final List<Map<String, Object>> variants = new ArrayList<>();
    final List<Map<String, Object>> prices = new ArrayList<>();

    final List<Map<String, Object>> guides = new ArrayList<>();
    final Map<String, Object> context = new LinkedHashMap<>();

    Map<String, Object> fields(String status, List<Map<String, Object>> tiers) {
      var fields = new LinkedHashMap<>(context);
      fields.put("状态", status);
      fields.put("销售规格", variants);
      if (!guides.isEmpty()) fields.put("指导价", guides);
      fields.put("层级价格", tiers);
      return fields;
    }
  }

  private Map<Product, Snapshot> snapshots(Kind kind, Long level, String name) {
    Map<Product, Snapshot> result = new LinkedHashMap<>();
    jdbc.query("""
        SELECT p.id, p.name, p.sku, p.publisher_type, p.created_by_account_id, p.source_status AS status,
               v.id AS sku_id, v.variant_label, v.cost_price, IF(v.inventory_opened,v.stock,0) AS stock,
               t.price_coefficient, t.price, COALESCE(t.price_source, 'auto') AS price_source
        FROM %1$s_products p
        JOIN %1$s_product_variants v ON v.%1$s_product_id=p.id AND v.spec_deleted=FALSE
        LEFT JOIN %1$s_product_prices t ON t.%1$s_product_id=p.id AND t.sku_id=v.id AND t.store_level_id=?
        WHERE p.source_status<>'purged'
        ORDER BY p.id, v.sku_order, v.id FOR UPDATE
        """.formatted(kind.key), rs -> {
          var product = new Product(rs.getLong("id"), rs.getString("name"), rs.getString("sku"),
              rs.getString("publisher_type"), rs.getObject("created_by_account_id", Long.class), rs.getString("status"));
          var snapshot = result.computeIfAbsent(product, ignored -> new Snapshot());
          var variant = new LinkedHashMap<String, Object>();
          variant.put("skuId", rs.getLong("sku_id"));
          variant.put("variantLabel", rs.getString("variant_label"));
          variant.put("costPrice", rs.getBigDecimal("cost_price"));
          variant.put("stock", rs.getObject("stock"));
          snapshot.variants.add(variant);
          var tier = new LinkedHashMap<String, Object>();
          tier.put("skuId", variant.get("skuId"));
          tier.put("variantLabel", variant.get("variantLabel"));
          tier.put("storeLevelId", level);
          tier.put("storeLevelName", name);
          tier.put("priceCoefficient", rs.getBigDecimal("price_coefficient"));
          tier.put("price", rs.getBigDecimal("price"));
          tier.put("priceSource", rs.getString("price_source"));
          snapshot.prices.add(tier);
        }, level);
    return result;
  }

  private JsonNode read(String value) {
    if (value == null) return null;
    try {
      return json.readTree(value);
    } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
      throw new IllegalStateException("规格快照读取失败", e);
    }
  }

  private void loadSalesContext(Kind kind, Map<Product, Snapshot> products) {
    Map<Long, Snapshot> byProduct = new LinkedHashMap<>();
    Map<Long, Map<String, Object>> bySku = new LinkedHashMap<>();
    products.forEach((product, snapshot) -> {
      byProduct.put(product.id(), snapshot);
      snapshot.variants.forEach(row -> bySku.put((Long) row.get("skuId"), row));
    });
    var ids = Map.of("ids", byProduct.keySet());
    named.query("""
        SELECT id, display_mode, sales_attributes, spec_group_ids
        FROM %1$s_product_variants WHERE %1$s_product_id IN (:ids) AND spec_deleted=FALSE
        """.formatted(kind.key), ids, rs -> {
          var variant = bySku.get(rs.getLong("id"));
          variant.put("displayMode", rs.getString("display_mode"));
          variant.put("salesAttributes", read(rs.getString("sales_attributes")));
          variant.put("specGroupIds", read(rs.getString("spec_group_ids")));
        });
    named.query("""
        SELECT id, spec_dimensions, attribute_display_order, attribute_template_snapshot
        FROM %s_products WHERE id IN (:ids)
        """.formatted(kind.key), ids, rs -> {
          var snapshot = byProduct.get(rs.getLong("id"));
          var template = read(rs.getString("attribute_template_snapshot"));
          JsonNode variants = json.valueToTree(snapshot.variants);
          var names = template != null ? ProductAttributeVersionService.usedNames(template, variants)
              : kind == Kind.FINISHED ? finished.salesAttributeNames(variants) : accessory.salesAttributeNames(variants);
          snapshot.context.put("销售属性名称", names);
          snapshot.context.put("规格维度", read(rs.getString("spec_dimensions")));
          snapshot.context.put("字段顺序", read(rs.getString("attribute_display_order")));
        });
  }

  void added(Kind kind, Long level, String name) {
    var columns = levelColumns();
    var batch = new LinkedHashMap<Product, Snapshot>();
    snapshots(kind, level, name).forEach((product, snapshot) -> {
      batch.put(product, snapshot);
      if (batch.size() == 500) {
        recordChanges(kind, level, columns, batch, Map.of(), "新增价格层级「" + name + "」", true);
        batch.clear();
      }
    });
    recordChanges(kind, level, columns, batch, Map.of(), "新增价格层级「" + name + "」", true);
  }

  void removed(Kind kind, Long level, String name, List<Level> columns) {
    recordChanges(kind, level, columns, snapshots(kind, level, name), Map.of(), "移除价格层级「" + name + "」", false);
  }

  void sync(Kind kind, Long level, String name, Runnable write) {
    var before = snapshots(kind, level, name);
    write.run();
    Map<Product, Snapshot> changed = new LinkedHashMap<>();
    Map<Long, Map<String, Object>> updated = new LinkedHashMap<>();
    snapshots(kind, level, name).forEach((product, snapshot) -> {
      var old = before.get(product);
      if (old != null && !old.prices.equals(snapshot.prices)) {
        changed.put(product, old);
        snapshot.prices.forEach(price -> updated.put((Long) price.get("skuId"), price));
      }
    });
    if (changed.isEmpty()) return;
    recordChanges(kind, level, levelColumns(), changed, updated, null, false);
  }

  private List<Level> levelColumns() {
    return jdbc.query("""
        SELECT id, name, sort_order FROM store_levels l
        ORDER BY sort_order, id
        """, (rs, i) -> new Level(rs.getLong(1), rs.getString(2), rs.getInt(3)));
  }

  private void recordChanges(Kind kind, Long level, List<Level> columns, Map<Product, Snapshot> products,
      Map<Long, Map<String, Object>> updated, String summary, boolean adding) {
    if (products.isEmpty()) return;
    loadSalesContext(kind, products);
    // Capture context once, including empty slots, in the order at the time of the event.
    Map<Long, Map<Long, Map<String, Object>>> bySku = new LinkedHashMap<>();
    named.query("""
        SELECT t.sku_id, t.store_level_id, t.price_coefficient, t.price, t.price_source
        FROM %1$s_product_prices t
        WHERE t.%1$s_product_id IN (:ids) AND t.store_level_id<>:level
        UNION ALL
        SELECT g.sku_id, NULL, g.price_coefficient, g.price, g.price_source
        FROM %1$s_product_guide_prices g WHERE g.%1$s_product_id IN (:ids)
        """.formatted(kind.key), Map.of("ids", products.keySet().stream().map(Product::id).toList(), "level", level), rs -> {
          var price = new LinkedHashMap<String, Object>();
          price.put("skuId", rs.getLong("sku_id"));
          price.put("priceCoefficient", rs.getBigDecimal("price_coefficient"));
          price.put("price", rs.getBigDecimal("price"));
          price.put("priceSource", rs.getString("price_source"));
          bySku.computeIfAbsent(rs.getLong("sku_id"), key -> new LinkedHashMap<>())
              .put(rs.getObject("store_level_id", Long.class), price);
        });
    products.forEach((product, snapshot) -> {
      List<Map<String, Object>> before = new ArrayList<>(), after = new ArrayList<>();
      for (var target : snapshot.prices) {
        var skuId = target.get("skuId");
        var saved = bySku.get(skuId);
        if (saved != null && saved.containsKey(null)) snapshot.guides.add(saved.get(null));
        for (var column : columns) {
          if (level.equals(column.id())) {
            before.add(target);
            if (updated.containsKey(skuId)) after.add(updated.get(skuId));
            continue;
          }
          var price = saved == null ? null : saved.get(column.id());
          if (price == null) {
            price = new LinkedHashMap<>();
            price.put("skuId", skuId);
            price.put("priceCoefficient", null);
            price.put("price", null);
            price.put("priceSource", "auto");
          }
          price.put("storeLevelId", column.id());
          price.put("storeLevelName", column.name());
          before.add(price);
          if (!adding) after.add(price);
        }
      }
      // Keep the original event delta separate from the full sales table used for display.
      if (adding) {
        record(kind, product, snapshot, List.of(), snapshot.prices, summary, before);
      } else {
        record(kind, product, snapshot, before, after, summary, List.of());
      }
    });
  }

  private void record(Kind kind, Product product, Snapshot snapshot,
      List<Map<String, Object>> previous, List<Map<String, Object>> current, String tierSummary,
      List<Map<String, Object>> addedSnapshot) {
    var before = snapshot.fields(product.status(), previous);
    var after = snapshot.fields(product.status(), current);
    if (!addedSnapshot.isEmpty()) after.put("新增级别价格快照", Map.of("tiers", addedSnapshot));
    if (kind == Kind.FINISHED) {
      var item = new FinishedProduct();
      item.setId(product.id());
      item.setName(product.name());
      item.setSku(product.sku());
      item.setPublisherType(product.publisher());
      item.setCreatedByAccountId(product.creator());
      finished.recordPriceOperation(item, before, after, tierSummary);
    } else {
      var item = new AccessoryProduct();
      item.setId(product.id());
      item.setName(product.name());
      item.setSku(product.sku());
      item.setPublisherType(product.publisher());
      item.setCreatedByAccountId(product.creator());
      accessory.recordPriceOperation(item, before, after, tierSummary);
    }
  }
}

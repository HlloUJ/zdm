package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/** A product audit may contain all SKUs. Only a real price delta creates a pricing-log item. */
final class CatalogPriceChanges {
  private CatalogPriceChanges() {}

  record Price(BigDecimal amount, BigDecimal rate, String source) {}
  record Change(String field, Price before, Price after) {}
  record Item(Long skuId, String label, List<Change> changes) {}
  record ItemRef(long skuId, String label) {}

  private static BigDecimal decimal(JsonNode value) {
    return value.isNumber() ? value.decimalValue().stripTrailingZeros() : null;
  }

  private static String source(JsonNode value) {
    return switch (value.asText("")) {
      case "auto", "跟随配置" -> "auto";
      case "manual", "手工价格" -> "manual";
      default -> null;
    };
  }

  private static Price price(JsonNode row) {
    var amount = decimal(row.path("price"));
    var rate = decimal(row.path("priceCoefficient"));
    // An unpriced store-level placeholder is not a recorded price.
    if (amount == null && rate == null) return null;
    return new Price(amount, rate, source(row.path("priceSource")));
  }

  private static final class Pair {
    String field;
    Price before;
    Price after;

    void accept(String label, String side, Price price) {
      if (label != null && !label.isBlank()) field = label;
      if ("before".equals(side)) before = price;
      else after = price;
    }
  }

  private static final class ItemBuilder {
    String label;
    final Map<String, Pair> prices = new LinkedHashMap<>();

    void accept(JsonNode row, String side, boolean guide) {
      String key = guide ? "guide" : row.path("storeLevelId").asText(row.path("storeLevelName").asText(""));
      if (key.isBlank()) return;
      String field = guide ? "指导价" : row.path("storeLevelName").asText(null);
      prices.computeIfAbsent(key, ignored -> new Pair()).accept(field, side, price(row));
      if (label == null) label = row.path("variantLabel").asText(null);
    }

    List<Change> changes() {
      var result = new ArrayList<Change>();
      prices.forEach((key, pair) -> {
        if (!Objects.equals(pair.before, pair.after)) {
          result.add(new Change(pair.field == null ? "门店级别 " + key : pair.field, pair.before, pair.after));
        }
      });
      return result;
    }
  }

  static List<Item> variants(JsonNode event) {
    Map<Long, ItemBuilder> items = new LinkedHashMap<>();
    for (String side : List.of("before", "after")) {
      for (var row : event.path("销售规格").path(side)) {
        long id = row.path("skuId").asLong();
        if (id > 0) items.computeIfAbsent(id, ignored -> new ItemBuilder()).label = row.path("variantLabel").asText(null);
      }
    }
    for (String field : List.of("指导价", "层级价格")) {
      for (String side : List.of("before", "after")) {
        for (var row : event.path(field).path(side)) {
          long id = row.path("skuId").asLong();
          if (id > 0) items.computeIfAbsent(id, ignored -> new ItemBuilder()).accept(row, side, "指导价".equals(field));
        }
      }
    }
    List<Item> result = new ArrayList<>();
    items.forEach((id, item) -> {
      var changes = item.changes();
      if (!changes.isEmpty()) result.add(new Item(id, item.label, changes));
    });
    return result;
  }

  // Preserve a stable item index in the audit itself without splitting the original merchandise event.
  static void indexVariants(ObjectMapper json, Map<String, Object> event) {
    if (!(event.get("销售规格") instanceof Map<?, ?> specs)) return;
    var changed = variants(json.valueToTree(event)).stream()
        .map(v -> new ItemRef(v.skuId(), v.label())).toList();
    Map<String, Object> snapshot = new LinkedHashMap<>();
    specs.forEach((key, value) -> snapshot.put(key.toString(), value));
    snapshot.put("pricingItems", changed);
    event.put("销售规格", snapshot);
  }

  private static Price guide(SlabInventory slab) {
    return slab.getGuidePrice() == null && slab.getGuidePriceCoefficient() == null ? null
        : new Price(slab.getGuidePrice(), slab.getGuidePriceCoefficient(), slab.getGuidePriceSource());
  }

  // Unlike the SKU table, the slab audit historically stored only the individual fields that changed.
  private static Object previous(Map<String, Object> event, String key, Object unchanged) {
    return event.get(key) instanceof Map<?, ?> change ? change.get("before") : unchanged;
  }

  static void captureSlab(Map<String, Object> event, SlabInventory after) {
    for (String key : List.of("指导价", "指导价系数", "指导价来源", "价格层级")) {
      if (!(event.get(key) instanceof Map<?, ?> change)) continue;
      Map<String, Object> snapshot = new LinkedHashMap<>();
      snapshot.put("before", change.get("before"));
      snapshot.put("after", change.get("after"));
      if (!"价格层级".equals(key)) {
        var amount = (BigDecimal) previous(event, "指导价", after.getGuidePrice());
        var rate = (BigDecimal) previous(event, "指导价系数", after.getGuidePriceCoefficient());
        var mode = (String) previous(event, "指导价来源", after.getGuidePriceSource());
        snapshot.put("guideBefore", amount == null && rate == null ? null : new Price(amount, rate, mode));
        snapshot.put("guideAfter", guide(after));
      }
      snapshot.put("size", size(after));
      event.put(key, snapshot);
      return;
    }
  }

  static String size(SlabInventory slab) {
    if (slab.getLengthMm() == null || slab.getWidthMm() == null || slab.getThicknessMm() == null) return null;
    return String.join(" × ", List.of(slab.getLengthMm(), slab.getWidthMm(), slab.getThicknessMm())
        .stream().map(n -> n.stripTrailingZeros().toPlainString()).toList()) + " mm";
  }

  private static Price slabGuide(JsonNode event, JsonNode snapshot, String side) {
    String key = "before".equals(side) ? "guideBefore" : "guideAfter";
    if (snapshot.has(key)) {
      var value = snapshot.path(key);
      if (value.isNull()) return null;
      return new Price(decimal(value.path("amount")), decimal(value.path("rate")), source(value.path("source")));
    }
    var amount = decimal(event.path("指导价").path(side));
    var rate = decimal(event.path("指导价系数").path(side));
    var mode = source(event.path("指导价来源").path(side));
    if (amount == null && rate == null && mode == null) return null;
    return new Price(amount, rate, mode);
  }

  static List<Item> slab(JsonNode event) {
    JsonNode snapshot = event.path("价格层级");
    boolean guideChanged = false;
    for (String key : List.of("指导价", "指导价系数", "指导价来源")) {
      if (event.has(key)) guideChanged = true;
      if (event.path(key).has("guideBefore")) snapshot = event.path(key);
    }
    var item = new ItemBuilder();
    for (String side : List.of("before", "after")) {
      if (guideChanged) {
        item.prices.computeIfAbsent("guide", ignored -> new Pair())
            .accept("指导价", side, slabGuide(event, snapshot, side));
      }
      for (var row : event.path("价格层级").path(side)) item.accept(row, side, false);
    }
    var changes = item.changes();
    return changes.isEmpty() ? List.of() : List.of(new Item(null, snapshot.path("size").asText(null), changes));
  }
}

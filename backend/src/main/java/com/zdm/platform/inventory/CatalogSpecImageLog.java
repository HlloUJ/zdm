package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.media.MediaHistoryService;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Supplier edit history uses the saved media identity, never a live product URL. */
final class CatalogSpecImageLog {
  private CatalogSpecImageLog() {}

  record Image(String field, long mediaId) {}

  static Map<Long, Image> capture(List<? extends CatalogSpecVariant> variants) {
    Map<Long, Image> images = new HashMap<>();
    if (variants != null) {
      for (var variant : variants) {
        var image = variant.getSpecImage();
        if (image != null) images.put(variant.getId(), new Image(image.field(), image.mediaId()));
      }
    }
    return images;
  }

  static Map<Long, Image> atRemoval(Map<Long, Image> saved, List<? extends CatalogSpecVariant> previous,
      Set<Long> removed, Map<Long, CatalogSpecImage> changes, List<? extends CatalogSpecChanges.Dimension> dimensions) {
    if (changes.isEmpty()) return saved;
    if (!removed.containsAll(changes.keySet())) throw new IllegalArgumentException(CatalogSpecChanges.STALE);
    var result = new HashMap<>(saved);
    String selected = CatalogSpecImage.selectedField(dimensions);
    for (var row : previous) {
      if (!changes.containsKey(row.getId())) continue;
      var photo = changes.get(row.getId());
      if (photo == null) {
        result.remove(row.getId());
        continue;
      }
      CatalogSpecImage.key(row, photo.field());
      if (photo.mediaId() == null || (selected != null && !selected.equals(photo.field()))) {
        throw new IllegalArgumentException("规格图片必须对应当前销售规格");
      }
      result.put(row.getId(), new Image(photo.field(), photo.mediaId()));
    }
    return result;
  }

  // Attach identities only to supplier edit logs, after both active and archived rows are present.
  static void include(ObjectNode snapshot, Map<Long, Image> images, List<CatalogSpecChanges.Task> removed) {
    var bySku = new HashMap<>(images);
    for (var task : removed) {
      if (task.snapshot() == null) continue;
      var image = task.snapshot().path("variant").path("specImage");
      if (image.path("mediaId").isIntegralNumber()) {
        bySku.put(task.skuId(), new Image(image.path("field").asText(), image.path("mediaId").asLong()));
      }
    }
    for (var row : snapshot.path("销售规格")) {
      if (!(row instanceof ObjectNode spec)) continue;
      var image = bySku.get(row.path("skuId").asLong());
      if (image != null) {
        spec.putObject("specImage").put("field", image.field()).put("mediaId", image.mediaId());
      } else if (row.hasNonNull("specRemoval")) {
        // Distinguish an empty snapshot from old records which did not record removed photos.
        spec.putNull("specImage");
      }
    }
  }

  // The full media list must still be retained on both sides by MediaHistoryService.
  static Map<String, Long> productMedia(JsonNode snapshot) {
    Map<String, Long> result = new HashMap<>();
    for (var item : snapshot.path("媒体")) {
      String field = item.path("field").asText();
      if (!field.startsWith("specSku:") && !field.startsWith("specGroup:")) {
        result.put(field, item.path("mediaId").asLong());
      }
    }
    return result;
  }

  static void resolve(JsonNode specs, ObjectMapper json, MediaHistoryService history) {
    if (!specs.path("supplyEdit").asBoolean()) return;
    // Older removal records omitted the archived picture. Only the same event and SKU are evidence.
    var originals = new HashMap<Long, JsonNode>();
    for (var row : specs.path("before")) {
      if (row.path("skuId").isIntegralNumber() && row.path("specImage").isObject() && !row.hasNonNull("specRemoval")) {
        originals.put(row.path("skuId").asLong(), row.path("specImage"));
      }
    }
    for (var row : specs.path("after")) {
      if (row instanceof ObjectNode deleted && "handled".equals(row.path("specRemoval").asText())
          && row.path("skuId").isIntegralNumber() && !row.has("specImage")) {
        var previous = originals.get(row.path("skuId").asLong());
        if (previous != null) deleted.set("specImage", previous.deepCopy());
      }
    }
    Map<Long, JsonNode> resources = new HashMap<>();
    for (String side : List.of("before", "after")) {
      for (var row : specs.path(side)) {
        if (row.path("specImage") instanceof ObjectNode image && image.path("mediaId").isIntegralNumber()) {
          long id = image.path("mediaId").asLong();
          image.set("resource", resources.computeIfAbsent(id, key -> json.valueToTree(history.view(key, "image"))));
        }
      }
    }
  }
}

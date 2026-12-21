package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.zdm.platform.media.MediaHistoryService;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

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

  static void include(ObjectNode snapshot, Map<Long, Image> images) {
    for (var row : snapshot.path("销售规格")) {
      var image = images.get(row.path("skuId").asLong());
      if (image != null && row instanceof ObjectNode spec) {
        spec.putObject("specImage").put("field", image.field()).put("mediaId", image.mediaId());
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

package com.zdm.platform.inventory;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.zdm.platform.media.MediaAssetService;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;

/** A single SKU or a resolved attribute group owns one product media reference. */
public record CatalogSpecImage(String field, Long mediaId,
    @JsonProperty(access = JsonProperty.Access.READ_ONLY) String url) {
  private static final String SINGLE = "specText";

  private static String key(CatalogSpecVariant row, String field) {
    if (!"layered".equals(row.getDisplayMode())) {
      if (SINGLE.equals(field)) return "specSku:" + row.getId();
    } else if (field != null && row.getSpecGroupIds() != null) {
      String id = row.getSpecGroupIds().get(field);
      if (id != null) return "specGroup:" + id;
    }
    throw new IllegalArgumentException("规格图片必须对应当前销售规格");
  }

  static String selectedField(List<? extends CatalogSpecChanges.Dimension> dimensions) {
    String dimension = null;
    if (dimensions != null) {
      for (var item : dimensions) {
        if (!Boolean.TRUE.equals(item.withImage())) continue;
        if (dimension != null) throw new IllegalArgumentException("只能为一层销售规格添加图片");
        dimension = item.key();
      }
    }
    return dimension;
  }

  // Called after SKU and group IDs have been resolved by the supplier save transaction.
  static void collect(List<? extends CatalogSpecVariant> rows, List<? extends CatalogSpecVariant> previous,
      List<? extends CatalogSpecChanges.Dimension> dimensions, Map<String, Long> media, MediaAssetService assets) {
    var old = new HashMap<String, CatalogSpecImage>();
    for (var row : previous) {
      var image = row.getSpecImage();
      if (image != null) old.put(key(row, image.field()), image);
    }
    var validated = new HashSet<Long>();
    var cleared = new HashSet<String>();
    String dimension = selectedField(dimensions);
    for (var row : rows) {
      var image = row.getSpecImage();
      if (!row.specImageSpecified()) image = find(row, old);
      if (image == null) {
        if (row.specImageSpecified() && row.getSpecGroupIds() != null) {
          row.getSpecGroupIds().values().forEach(id -> cleared.add("specGroup:" + id));
        }
        continue;
      }
      String fieldKey = key(row, image.field());
      if (dimension != null && !dimension.equals(image.field())) {
        throw new IllegalArgumentException("只能为一层销售规格添加图片");
      }
      dimension = image.field();
      if (image.mediaId() == null) throw new IllegalArgumentException("请选择规格图片");
      Long assigned = media.putIfAbsent(fieldKey, image.mediaId());
      if (assigned != null && !assigned.equals(image.mediaId())) {
        throw new IllegalArgumentException("同一规格值只能设置一张图片");
      }
      if (validated.add(image.mediaId())) {
        requireImage(assets, image.mediaId());
      }
    }
    if (cleared.stream().anyMatch(media::containsKey)) {
      throw new IllegalArgumentException("同一规格值的图片设置不一致");
    }
  }

  static void requireImage(MediaAssetService assets, long id) {
    var asset = assets.requireAvailable(id);
    if (!"image".equals(asset.getMediaType()) || !"public".equals(asset.getAccessLevel())) {
      throw new IllegalArgumentException("请选择有效的规格图片");
    }
  }

  private static CatalogSpecImage find(CatalogSpecVariant row, Map<String, CatalogSpecImage> images) {
    if (!"layered".equals(row.getDisplayMode())) return images.get(key(row, SINGLE));
    if (row.getSpecGroupIds() == null) return null;
    for (var entry : row.getSpecGroupIds().entrySet()) {
      var image = images.get("specGroup:" + entry.getValue());
      if (image != null) return new CatalogSpecImage(entry.getKey(), image.mediaId(), image.url());
    }
    return null;
  }

  static void attach(JdbcTemplate jdbc, String domain, Map<Long, ? extends List<? extends CatalogSpecVariant>> products) {
    if (products.isEmpty()) return;
    var refs = new HashMap<Long, Map<String, CatalogSpecImage>>();
    var args = new java.util.ArrayList<Object>();
    args.add(domain);
    args.addAll(products.keySet());
    jdbc.query("""
        SELECT r.business_id,r.field_key,r.media_id,a.public_id FROM media_references r
        JOIN media_assets a ON a.id=r.media_id AND a.access_level='public'
          AND a.media_type='image' AND a.status<>'deleted'
        WHERE r.business_domain=? AND r.business_id IN (%s) AND r.reference_kind='BUSINESS'
          AND (r.field_key LIKE 'specSku:%%' OR r.field_key LIKE 'specGroup:%%')
        """.formatted(String.join(",", Collections.nCopies(products.size(), "?"))),
        (RowCallbackHandler) row -> refs.computeIfAbsent(row.getLong(1), ignored -> new HashMap<>())
            .put(row.getString(2), new CatalogSpecImage(SINGLE, row.getLong(3), "/api/open/media/" + row.getString(4))),
        args.toArray());
    refs.forEach((id, images) -> products.get(id).forEach(row -> row.setSpecImage(find(row, images))));
  }
}

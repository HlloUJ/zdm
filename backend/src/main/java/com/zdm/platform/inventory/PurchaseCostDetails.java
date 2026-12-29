package com.zdm.platform.inventory;

import com.fasterxml.jackson.databind.JsonNode;
import com.zdm.platform.common.ProductFormCatalogDirectory;
import com.zdm.platform.media.MediaAssetService;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Only the fields used by the read-only drawer. Never serialize a priced entity to purchasing. */
@Service
public class PurchaseCostDetails {
  sealed interface Detail permits CatalogDetail, SlabDetail {}
  record CatalogDetail(Product product, Sku sku, Map<String, String> labels) implements Detail {}
  record Product(Long id, String name, String category, String image, String detail, List<Attribute> attributes,
      List<TemplateField> attributeTemplateSnapshot, Map<String, List<String>> attributeDisplayOrder,
      List<Dimension> specDimensions) {}
  record Attribute(Long attributeId, String attributeName, String value) {}
  record TemplateField(long attributeId, String name, String attributeRole, boolean skuFlag, int sortOrder) {}
  record Dimension(String key, String name) {}
  record Sku(Long id, String variantLabel, String displayMode, Map<String, String> salesAttributes,
      String material, String lengthValue, String color, String sizeValue, CatalogSpecImage specImage) {}

  record SlabDetail(Slab slab) implements Detail {}
  record Slab(Long id, String name, String code, String blockNo, String variety, String origin, String texture,
      String color, String grade, BigDecimal lengthMm, BigDecimal widthMm, BigDecimal thicknessMm,
      BigDecimal areaSquareMeter, BigDecimal toleranceMm, BigDecimal corner1LengthMm, BigDecimal corner1WidthMm,
      BigDecimal corner2LengthMm, BigDecimal corner2WidthMm, BigDecimal corner3LengthMm, BigDecimal corner3WidthMm,
      BigDecimal corner4LengthMm, BigDecimal corner4WidthMm, String image, String scanImageUrl, String designImageUrl,
      String videoUrl, String videoCoverUrl) {}

  private final PurchaseCosts costs;
  private final ProductFormCatalogDirectory catalog;
  private final FinishedProductService finished;
  private final AccessoryProductService accessories;
  private final FinishedProductVariantMapper finishedVariants;
  private final AccessoryProductVariantMapper accessoryVariants;
  private final SlabInventoryService slabs;
  private final MediaAssetService media;
  private final JdbcTemplate jdbc;

  public PurchaseCostDetails(PurchaseCosts costs, ProductFormCatalogDirectory catalog,
      FinishedProductService finished, AccessoryProductService accessories,
      FinishedProductVariantMapper finishedVariants, AccessoryProductVariantMapper accessoryVariants,
      SlabInventoryService slabs, MediaAssetService media, JdbcTemplate jdbc) {
    this.costs = costs;
    this.catalog = catalog;
    this.finished = finished;
    this.accessories = accessories;
    this.finishedVariants = finishedVariants;
    this.accessoryVariants = accessoryVariants;
    this.slabs = slabs;
    this.media = media;
    this.jdbc = jdbc;
  }

  @Transactional(readOnly = true)
  public Detail get(String resource, long productId, long id) {
    return switch (costs.requireDetail(resource, productId, id)) {
      case SLAB -> slab(productId);
      case FINISHED -> {
        var p = finished.visibleDetail(productId);
        var v = finishedVariants.selectById(id);
        if (p == null || v == null || !p.getId().equals(v.getFinishedProductId())) throw unavailable();
        finished.attachCatalogContent(p, true);
        var product = new Product(p.getId(), p.getName(), category(p.getCategoryId(), catalog.finishedCategories()),
            firstImage(p.getMainImageUrls(), p.getMainImageUrl()), p.getDetail(),
            p.getAttributes().stream().map(a -> new Attribute(a.getAttributeId(), a.getAttributeName(), a.getValue())).toList(),
            template(p.getAttributeTemplateSnapshot()), p.getAttributeDisplayOrder(), dimensions(p.getSpecDimensions()));
        yield variant(product, v, "FINISHED_PRODUCT", catalog.finishedAttributes());
      }
      case ACCESSORY -> {
        var p = accessories.visibleDetail(productId);
        var v = accessoryVariants.selectById(id);
        if (p == null || v == null || !p.getId().equals(v.getAccessoryProductId())) throw unavailable();
        accessories.attachCatalogContent(p, true);
        var product = new Product(p.getId(), p.getName(), category(p.getCategoryId(), catalog.accessoryCategories()),
            firstImage(p.getMainImageUrls(), p.getMainImageUrl()), p.getDetail(),
            p.getAttributes().stream().map(a -> new Attribute(a.getAttributeId(), a.getAttributeName(), a.getValue())).toList(),
            template(p.getAttributeTemplateSnapshot()), p.getAttributeDisplayOrder(), dimensions(p.getSpecDimensions()));
        yield variant(product, v, "ACCESSORY_PRODUCT", catalog.accessoryAttributes());
      }
    };
  }

  private CatalogDetail variant(Product product, CatalogSpecVariant v, String domain,
      List<ProductFormCatalogDirectory.Attribute> attributes) {
    CatalogSpecImage.attach(jdbc, domain, Map.of(product.id(), List.of(v)));
    var sku = new Sku(v.getId(), v.getVariantLabel(), v.getDisplayMode(), v.getSalesAttributes(),
        v.getMaterial(), v.getLengthValue(), v.getColor(), v.getSizeValue(), v.getSpecImage());
    var labels = new HashMap<String, String>();
    if (sku.salesAttributes() != null) {
      for (var a : attributes) {
        var key = "attribute_" + a.id();
        if (sku.salesAttributes().containsKey(key)) labels.put(key, a.name());
      }
    }
    return new CatalogDetail(product, sku, labels);
  }

  private static String category(Long id, List<ProductFormCatalogDirectory.Category> categories) {
    var byId = new HashMap<Long, ProductFormCatalogDirectory.Category>();
    categories.forEach(item -> byId.put(item.id(), item));
    var path = new ArrayList<String>();
    for (var item = byId.remove(id); item != null; item = byId.remove(item.parentId())) path.addFirst(item.name());
    return path.isEmpty() ? "未分类" : String.join(" / ", path);
  }

  private static String firstImage(List<String> urls, String fallback) {
    return urls.isEmpty() ? fallback : urls.getFirst();
  }

  private static List<TemplateField> template(JsonNode snapshot) {
    var fields = new ArrayList<TemplateField>();
    if (snapshot != null && snapshot.isArray()) {
      for (var field : snapshot) {
        fields.add(new TemplateField(field.path("attributeId").asLong(), field.path("name").asText(),
            field.path("attributeRole").asText(), field.path("skuFlag").asBoolean(), field.path("sortOrder").asInt()));
      }
    }
    return fields;
  }

  private static List<Dimension> dimensions(List<? extends CatalogSpecChanges.Dimension> fields) {
    return fields == null ? List.of() : fields.stream().map(d -> new Dimension(d.key(), d.name())).toList();
  }

  private SlabDetail slab(long id) {
    var p = slabs.visibleRecord(id);
    if (p == null) throw unavailable();
    var options = slabs.listPublishOptions();
    var colors = options.colorCategories().stream().flatMap(group -> group.children().stream()).toList();
    String variety = p.getVarietyName() != null ? p.getVarietyName() :
        p.getVarietyId() == null ? "-" : "品种 #" + p.getVarietyId();
    return new SlabDetail(new Slab(p.getId(), p.getName(), p.getSerialNo(), p.getBlockNo(), variety,
        p.getOriginName() == null ? "-" : p.getOriginName(), label(options.textures(), p.getTextureId()),
        label(colors, p.getColorId()), label(options.grades(), p.getGradeId()), p.getLengthMm(), p.getWidthMm(),
        p.getThicknessMm(), p.getAreaSquareMeter(), p.getToleranceMm(), p.getCorner1LengthMm(), p.getCorner1WidthMm(),
        p.getCorner2LengthMm(), p.getCorner2WidthMm(), p.getCorner3LengthMm(), p.getCorner3WidthMm(),
        p.getCorner4LengthMm(), p.getCorner4WidthMm(), media.publicImageUrl(p.getMainImageMediaId()),
        media.publicImageUrl(p.getScanImageMediaId()), media.publicImageUrl(p.getDesignImageMediaId()),
        media.readablePublicUrl(p.getVideoMediaId()), media.publicImageUrl(p.getVideoCoverMediaId())));
  }

  private static String label(List<SlabPublishOption> options, Long id) {
    return options.stream().filter(o -> o.id().equals(id))
        .map(o -> o.description() == null || o.description().isEmpty() ? o.label() : o.label() + "（" + o.description() + "）")
        .findFirst().orElse("-");
  }

  private static AccessDeniedException unavailable() {
    return new AccessDeniedException("无权查看该商品");
  }
}

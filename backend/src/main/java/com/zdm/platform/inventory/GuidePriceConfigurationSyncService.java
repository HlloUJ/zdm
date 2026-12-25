package com.zdm.platform.inventory;

import java.math.BigDecimal;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Each commodity has exactly one platform guide-price configuration. */
@Service
public class GuidePriceConfigurationSyncService {
  public enum Commodity {
    FINISHED("finished"), ACCESSORY("accessory");
    private final String prefix;
    Commodity(String prefix) { this.prefix = prefix; }
  }
  private final JdbcTemplate jdbc;
  private final CatalogSpecChanges specChanges;
  public GuidePriceConfigurationSyncService(JdbcTemplate jdbc, @org.springframework.context.annotation.Lazy CatalogSpecChanges specChanges) {
    this.jdbc = jdbc;
    this.specChanges = specChanges;
  }

  public void sync(Commodity commodity, BigDecimal coefficient) {
    String prefix = commodity.prefix;
    String products = prefix + "_products";
    String guides = prefix + "_product_guide_prices";
    String variants = prefix + "_product_variants";
    String key = prefix + "_product_id";
    jdbc.update("UPDATE " + guides + " guide INNER JOIN " + products + " product ON product.id=guide." + key
        + " JOIN " + variants + " active ON active.id=guide.sku_id AND active.spec_deleted=FALSE"
        + " SET guide.price_coefficient=?, guide.price=ROUND(guide.cost_price * ?, 2)"
        + " WHERE guide.price_source='auto' AND product.source_status<>'purged'", coefficient, coefficient);
    jdbc.update("INSERT INTO " + guides + " (" + key + ",sku_id,variant_label,price_coefficient,cost_price,price,price_source)"
        + " SELECT product.id, variant.id, variant.variant_label, ?, variant.cost_price, ROUND(variant.cost_price * ?,2),'auto'"
        + " FROM " + products + " product INNER JOIN " + variants + " variant ON variant." + key + "=product.id"
        + " LEFT JOIN " + guides + " guide ON guide." + key + "=product.id AND guide.sku_id=variant.id"
        + " WHERE variant.spec_deleted=FALSE AND guide.id IS NULL AND product.source_status<>'purged'"
        + " AND variant.cost_price >= 0", coefficient, coefficient);
    jdbc.update("UPDATE " + products + " product SET product.guide_price=(SELECT guide.price FROM " + guides
        + " guide JOIN " + variants + " v ON v.id=guide.sku_id WHERE guide." + key + "=product.id AND v.spec_deleted=FALSE ORDER BY v.sku_order,v.id LIMIT 1)"
        + " WHERE product.source_status<>'purged' AND EXISTS (SELECT 1 FROM " + guides
        + " followed WHERE followed." + key + "=product.id AND followed.price_source='auto')");
    specChanges.releasePriced(CatalogSpecChanges.Kind.valueOf(commodity.name()), null);
  }
}

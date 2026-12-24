package com.zdm.platform.inventory;

import org.springframework.jdbc.core.JdbcTemplate;

/** Populate the active supplier SKUs and current tier needed for a store listing fixture. */
public final class SupplyCatalogFixture {
  private SupplyCatalogFixture() {}

  public static void ready(JdbcTemplate jdbc, String kind, long store, long product, long level) {
    if (!java.util.List.of("finished", "accessory").contains(kind)) throw new IllegalArgumentException();
    jdbc.update("INSERT INTO store_levels(id,name,sort_order) SELECT ?,?,1 WHERE NOT EXISTS (SELECT 1 FROM store_levels WHERE id=?)",
        level,"测试级别"+level,level);
    jdbc.update("UPDATE stores SET store_level_id=? WHERE id=?",level,store);
    jdbc.update("""
        INSERT INTO %1$s_product_guide_prices (%1$s_product_id,sku_id,variant_label,cost_price,price_coefficient,price,price_source)
        SELECT v.%1$s_product_id,v.id,v.variant_label,v.cost_price,2,v.cost_price*2,'manual'
        FROM %1$s_product_variants v LEFT JOIN %1$s_product_guide_prices g ON g.sku_id=v.id
        WHERE v.%1$s_product_id=? AND v.spec_deleted=FALSE AND g.id IS NULL
        """.formatted(kind),product);
    jdbc.update("""
        INSERT INTO %1$s_product_prices (%1$s_product_id,sku_id,variant_label,store_level_id,store_level_name,cost_price,price_coefficient,price,price_source)
        SELECT v.%1$s_product_id,v.id,v.variant_label,l.id,l.name,v.cost_price,1.5,v.cost_price*1.5,'manual'
        FROM %1$s_product_variants v JOIN store_levels l ON l.id=?
        LEFT JOIN %1$s_product_prices p ON p.sku_id=v.id AND p.store_level_id=l.id
        WHERE v.%1$s_product_id=? AND v.spec_deleted=FALSE AND p.id IS NULL
        """.formatted(kind),level,product);
  }
}

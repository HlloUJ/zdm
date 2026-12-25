-- Retain all original product, store, media, price and order identities. The previous
-- operations fields remain historical and never grant visibility. Only fill missing prices.

-- finished
INSERT INTO finished_product_prices
  (finished_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id)
SELECT p.id,v.id,v.variant_label,l.id,l.name,c.price_coefficient,v.cost_price,ROUND(v.cost_price*c.price_coefficient,2),'auto',c.id
FROM finished_products p
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.spec_deleted=FALSE
JOIN finished_markup_configurations c ON c.legacy_seeded=FALSE AND c.price_coefficient>=0
JOIN store_levels l ON l.id=c.store_level_id
LEFT JOIN finished_product_prices price ON price.finished_product_id=p.id AND price.store_level_id=l.id AND price.sku_id=v.id
WHERE p.source_status IN ('warehouse','selling') AND price.id IS NULL AND v.cost_price>=0;

INSERT INTO finished_product_guide_prices
  (finished_product_id,sku_id,variant_label,price_coefficient,cost_price,price,price_source)
SELECT p.id,v.id,v.variant_label,c.price_coefficient,v.cost_price,ROUND(v.cost_price*c.price_coefficient,2),'auto'
FROM finished_products p
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.spec_deleted=FALSE
JOIN finished_guide_price_settings c ON c.id=1 AND c.price_coefficient>=0
LEFT JOIN finished_product_guide_prices g ON g.finished_product_id=p.id AND g.sku_id=v.id
WHERE p.source_status IN ('warehouse','selling') AND g.id IS NULL AND v.cost_price>=0;

UPDATE finished_products p SET p.guide_price=(
  SELECT g.price FROM finished_product_guide_prices g JOIN finished_product_variants v ON v.id=g.sku_id
  WHERE g.finished_product_id=p.id AND v.spec_deleted=FALSE ORDER BY v.sku_order,v.id LIMIT 1
),p.updated_at=p.updated_at WHERE p.guide_price IS NULL AND p.source_status IN ('warehouse','selling');

-- A priced addition is available to stores, which still set their own selling price.
INSERT INTO catalog_spec_tasks(product_kind,product_id,store_id,sku_id,task_state,snapshot,handled,tenant_id)
SELECT 'finished',p.id,l.store_id,v.id,'pricing',NULL,FALSE,l.tenant_id
FROM catalog_spec_tasks t
JOIN finished_products p ON p.id=t.product_id AND p.source_status IN ('warehouse','selling')
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.spec_deleted=FALSE AND v.id=t.sku_id
JOIN store_finished_products l ON l.finished_product_id=p.id
LEFT JOIN catalog_spec_tasks own ON own.product_kind=t.product_kind AND own.product_id=t.product_id
  AND own.sku_id=t.sku_id AND own.store_id=l.store_id
WHERE t.product_kind='finished' AND t.store_id=0 AND t.task_state='pricing' AND t.handled=FALSE
  AND own.sku_id IS NULL AND v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM finished_product_guide_prices g WHERE g.finished_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM finished_product_prices price WHERE price.finished_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        )));

UPDATE catalog_spec_tasks t
JOIN finished_products p ON p.id=t.product_id AND p.source_status IN ('warehouse','selling')
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.spec_deleted=FALSE AND v.id=t.sku_id
SET t.handled=TRUE
WHERE t.product_kind='finished' AND t.store_id=0 AND t.task_state='pricing' AND t.handled=FALSE AND v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM finished_product_guide_prices g WHERE g.finished_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM finished_product_prices price WHERE price.finished_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        )));

-- Incomplete legacy publications return to the supply warehouse. Never revive sold-out or recycled goods.
UPDATE finished_products p SET p.source_status='warehouse', p.updated_at=p.updated_at
WHERE p.source_status='selling' AND p.supply_sold_out=FALSE AND (
  p.supplier_id IS NULL OR p.category_id IS NULL OR NULLIF(TRIM(p.name),'') IS NULL
  OR NULLIF(TRIM(p.detail),'') IS NULL OR p.main_image_media_id IS NULL OR p.video_media_id IS NULL
  OR NOT EXISTS (SELECT 1 FROM finished_product_variants v WHERE v.finished_product_id=p.id AND v.spec_deleted=FALSE)
  OR EXISTS (SELECT 1 FROM finished_product_variants v WHERE v.finished_product_id=p.id AND v.spec_deleted=FALSE
    AND (v.cost_price IS NULL OR NOT (v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM finished_product_guide_prices g WHERE g.finished_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM finished_product_prices price WHERE price.finished_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        ))))))
);

-- accessory
INSERT INTO accessory_product_prices
  (accessory_product_id,sku_id,variant_label,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id)
SELECT p.id,v.id,v.variant_label,l.id,l.name,c.price_coefficient,v.cost_price,ROUND(v.cost_price*c.price_coefficient,2),'auto',c.id
FROM accessory_products p
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.spec_deleted=FALSE
JOIN accessory_markup_configurations c ON c.legacy_seeded=FALSE AND c.price_coefficient>=0
JOIN store_levels l ON l.id=c.store_level_id
LEFT JOIN accessory_product_prices price ON price.accessory_product_id=p.id AND price.store_level_id=l.id AND price.sku_id=v.id
WHERE p.source_status IN ('warehouse','selling') AND price.id IS NULL AND v.cost_price>=0;

INSERT INTO accessory_product_guide_prices
  (accessory_product_id,sku_id,variant_label,price_coefficient,cost_price,price,price_source)
SELECT p.id,v.id,v.variant_label,c.price_coefficient,v.cost_price,ROUND(v.cost_price*c.price_coefficient,2),'auto'
FROM accessory_products p
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.spec_deleted=FALSE
JOIN accessory_guide_price_settings c ON c.id=1 AND c.price_coefficient>=0
LEFT JOIN accessory_product_guide_prices g ON g.accessory_product_id=p.id AND g.sku_id=v.id
WHERE p.source_status IN ('warehouse','selling') AND g.id IS NULL AND v.cost_price>=0;

UPDATE accessory_products p SET p.guide_price=(
  SELECT g.price FROM accessory_product_guide_prices g JOIN accessory_product_variants v ON v.id=g.sku_id
  WHERE g.accessory_product_id=p.id AND v.spec_deleted=FALSE ORDER BY v.sku_order,v.id LIMIT 1
),p.updated_at=p.updated_at WHERE p.guide_price IS NULL AND p.source_status IN ('warehouse','selling');

-- A priced addition is available to stores, which still set their own selling price.
INSERT INTO catalog_spec_tasks(product_kind,product_id,store_id,sku_id,task_state,snapshot,handled,tenant_id)
SELECT 'accessory',p.id,l.store_id,v.id,'pricing',NULL,FALSE,l.tenant_id
FROM catalog_spec_tasks t
JOIN accessory_products p ON p.id=t.product_id AND p.source_status IN ('warehouse','selling')
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.spec_deleted=FALSE AND v.id=t.sku_id
JOIN store_accessory_products l ON l.accessory_product_id=p.id
LEFT JOIN catalog_spec_tasks own ON own.product_kind=t.product_kind AND own.product_id=t.product_id
  AND own.sku_id=t.sku_id AND own.store_id=l.store_id
WHERE t.product_kind='accessory' AND t.store_id=0 AND t.task_state='pricing' AND t.handled=FALSE
  AND own.sku_id IS NULL AND v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM accessory_product_guide_prices g WHERE g.accessory_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM accessory_product_prices price WHERE price.accessory_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        )));

UPDATE catalog_spec_tasks t
JOIN accessory_products p ON p.id=t.product_id AND p.source_status IN ('warehouse','selling')
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.spec_deleted=FALSE AND v.id=t.sku_id
SET t.handled=TRUE
WHERE t.product_kind='accessory' AND t.store_id=0 AND t.task_state='pricing' AND t.handled=FALSE AND v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM accessory_product_guide_prices g WHERE g.accessory_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM accessory_product_prices price WHERE price.accessory_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        )));

-- Incomplete legacy publications return to the supply warehouse. Never revive sold-out or recycled goods.
UPDATE accessory_products p SET p.source_status='warehouse', p.updated_at=p.updated_at
WHERE p.source_status='selling' AND p.supply_sold_out=FALSE AND (
  p.supplier_id IS NULL OR p.category_id IS NULL OR NULLIF(TRIM(p.name),'') IS NULL
  OR NULLIF(TRIM(p.detail),'') IS NULL OR p.main_image_media_id IS NULL OR p.video_media_id IS NULL
  OR NOT EXISTS (SELECT 1 FROM accessory_product_variants v WHERE v.accessory_product_id=p.id AND v.spec_deleted=FALSE)
  OR EXISTS (SELECT 1 FROM accessory_product_variants v WHERE v.accessory_product_id=p.id AND v.spec_deleted=FALSE
    AND (v.cost_price IS NULL OR NOT (v.cost_price>=0 AND EXISTS (
        SELECT 1 FROM accessory_product_guide_prices g WHERE g.accessory_product_id=p.id AND g.sku_id=v.id
          AND g.price>=0 AND g.price_coefficient>=0 AND g.cost_price=v.cost_price
      ) AND NOT (NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM accessory_product_prices price WHERE price.accessory_product_id=p.id AND price.sku_id=v.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=v.cost_price
        ))))))
);

-- slab
INSERT INTO slab_prices
  (slab_id,store_level_id,store_level_name,price_coefficient,cost_price,price,price_source,source_configuration_id)
SELECT p.id,l.id,l.name,c.price_coefficient,p.cost_price,ROUND(p.cost_price*c.price_coefficient,2),'auto',c.id
FROM slab_inventory p
JOIN slab_markup_configurations c ON c.legacy_seeded=FALSE AND c.price_coefficient>=0
JOIN store_levels l ON l.id=c.store_level_id
LEFT JOIN slab_prices price ON price.slab_id=p.id AND price.store_level_id=l.id
WHERE p.source_status IN ('warehouse','selling') AND price.id IS NULL AND p.cost_price>=0;

UPDATE slab_inventory p JOIN slab_guide_price_settings c ON c.id=1
SET p.guide_price=ROUND(p.cost_price*c.price_coefficient,2), p.guide_price_coefficient=c.price_coefficient,
    p.guide_price_source='auto', p.updated_at=p.updated_at
WHERE p.source_status IN ('warehouse','selling') AND p.guide_price IS NULL AND p.guide_price_coefficient IS NULL
  AND p.cost_price>=0 AND c.price_coefficient>=0;

-- Incomplete legacy publications return to the supply warehouse. Never revive sold-out or recycled goods.
UPDATE slab_inventory p SET p.source_status='warehouse', p.updated_at=p.updated_at
WHERE p.source_status='selling' AND p.stock>0 AND (
  p.supplier_id IS NULL OR p.variety_id IS NULL OR p.origin_id IS NULL OR p.texture_id IS NULL
  OR p.color_id IS NULL OR p.grade_id IS NULL OR NULLIF(TRIM(p.block_no),'') IS NULL
  OR p.main_image_media_id IS NULL OR p.scan_image_media_id IS NULL OR p.design_image_media_id IS NULL
  OR p.length_mm IS NULL OR p.width_mm IS NULL OR p.thickness_mm IS NULL
  OR p.guide_price IS NULL OR p.guide_price_coefficient IS NULL OR p.cost_price IS NULL
  OR p.cost_price<0 OR p.guide_price<0 OR p.guide_price_coefficient<0 OR NOT EXISTS (SELECT 1 FROM store_levels)
        OR EXISTS (SELECT 1 FROM store_levels l WHERE NOT EXISTS (
          SELECT 1 FROM slab_prices price WHERE price.slab_id=p.id
            AND price.store_level_id=l.id AND price.price>=0 AND price.price_coefficient>=0 AND price.cost_price=p.cost_price
        ))
);

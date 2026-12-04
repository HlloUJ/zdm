-- Use a repeatable read on the same dataset before and after the Flyway upgrade.
-- Keep both outputs. Compare by product ID, SKU ID and local listing ID; merchant codes are not identity.
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
START TRANSACTION READ ONLY;

WITH holdings AS (
  SELECT 'finished' AS product_type,'supply-chain' AS client,NULL AS store_id,id AS product_id,id AS local_id,
         category_id,source_status AS local_state,total_stock AS stock,supplier_id FROM finished_products WHERE source_status<>'purged'
  UNION ALL SELECT 'finished','admin',NULL,id,id,category_id,status,total_stock,supplier_id FROM finished_products WHERE NOT operations_deleted
  UNION ALL SELECT 'finished','store',l.store_id,p.id,l.id,l.store_category_id,l.status,p.total_stock,p.supplier_id
    FROM store_finished_products l JOIN finished_products p ON p.id=l.finished_product_id
  UNION ALL SELECT 'accessory','supply-chain',NULL,id,id,category_id,source_status,total_stock,supplier_id FROM accessory_products WHERE source_status<>'purged'
  UNION ALL SELECT 'accessory','admin',NULL,id,id,category_id,status,total_stock,supplier_id FROM accessory_products WHERE NOT operations_deleted
  UNION ALL SELECT 'accessory','store',l.store_id,p.id,l.id,l.store_category_id,l.status,p.total_stock,p.supplier_id
    FROM store_accessory_products l JOIN accessory_products p ON p.id=l.accessory_product_id
  UNION ALL SELECT 'slab','supply-chain',NULL,id,id,NULL,source_status,stock,supplier_id FROM slab_inventory WHERE source_status<>'purged'
  UNION ALL SELECT 'slab','admin',NULL,id,id,NULL,status,stock,supplier_id FROM slab_inventory WHERE NOT operations_deleted
)
SELECT h.*,IF(h.stock=0,'soldOut',h.local_state) AS effective_state,s.name AS original_supplier_name,
       COUNT(*) OVER (PARTITION BY product_type,client,store_id) AS held_count,
       COUNT(*) OVER (PARTITION BY product_type,client,store_id,IF(stock=0,'soldOut',local_state)) AS state_count,
       COUNT(*) OVER (PARTITION BY product_type,client,store_id,category_id) AS category_count
FROM holdings h LEFT JOIN suppliers s ON s.id=h.supplier_id
ORDER BY product_type,client,store_id,local_id;

SELECT 'finished' AS product_type,l.store_id,l.id AS listing_id,p.id AS product_id,v.id AS sku_id,
       v.stock,price.price_mode,price.sale_price,price.sale_coefficient,tier.price AS partner_price,guide.price AS guide_price
FROM store_finished_products l JOIN stores s ON s.id=l.store_id JOIN finished_products p ON p.id=l.finished_product_id
JOIN finished_product_variants v ON v.finished_product_id=p.id
LEFT JOIN store_finished_sale_prices price ON price.listing_id=l.id AND price.sku_id=v.id
LEFT JOIN finished_product_prices tier ON tier.finished_product_id=p.id AND tier.sku_id=v.id AND tier.store_level_id=s.store_level_id
LEFT JOIN finished_product_guide_prices guide ON guide.finished_product_id=p.id AND guide.sku_id=v.id
UNION ALL SELECT 'accessory',l.store_id,l.id,p.id,v.id,v.stock,price.price_mode,price.sale_price,price.sale_coefficient,tier.price,guide.price
FROM store_accessory_products l JOIN stores s ON s.id=l.store_id JOIN accessory_products p ON p.id=l.accessory_product_id
JOIN accessory_product_variants v ON v.accessory_product_id=p.id
LEFT JOIN store_accessory_sale_prices price ON price.listing_id=l.id AND price.sku_id=v.id
LEFT JOIN accessory_product_prices tier ON tier.accessory_product_id=p.id AND tier.sku_id=v.id AND tier.store_level_id=s.store_level_id
LEFT JOIN accessory_product_guide_prices guide ON guide.accessory_product_id=p.id AND guide.sku_id=v.id
ORDER BY product_type,store_id,listing_id,sku_id;

SELECT b.store_id,b.id,b.shelf,m.member_type,m.record_id,m.product_id,m.quantity,m.position_index
FROM store_bundles b JOIN store_bundle_members m ON m.bundle_id=b.id ORDER BY b.store_id,b.id,m.position_index;

SELECT r.business_domain,r.business_id,r.field_key,r.media_id,a.public_id,a.status
FROM media_references r LEFT JOIN media_assets a ON a.id=r.media_id
WHERE r.business_domain IN ('FINISHED_PRODUCT','ACCESSORY_PRODUCT','SLAB')
ORDER BY r.business_domain,r.business_id,r.field_key;

SELECT 'finished' AS product_type,business_client_code AS client,NULL AS store_id,COUNT(*) AS log_count
FROM finished_operation_logs GROUP BY business_client_code
UNION ALL SELECT 'accessory',business_client_code,NULL,COUNT(*) FROM accessory_operation_logs GROUP BY business_client_code
UNION ALL SELECT 'slab',business_client_code,NULL,COUNT(*) FROM slab_operation_logs GROUP BY business_client_code
UNION ALL SELECT 'finished','store',store_id,COUNT(*) FROM store_finished_operation_logs GROUP BY store_id
UNION ALL SELECT 'accessory','store',store_id,COUNT(*) FROM store_accessory_operation_logs GROUP BY store_id
ORDER BY product_type,client,store_id;

COMMIT;

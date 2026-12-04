-- Read-only post-migration reconciliation. Unknown history requires verification against retained business records.
SELECT 'finished' AS product_type, p.id AS product_id, NULL AS sku_id, 'supply-chain' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM finished_products p WHERE p.total_stock=0 AND p.sold_out_supply_state IS NULL
UNION ALL
SELECT 'finished' AS product_type, p.id AS product_id, NULL AS sku_id, 'admin' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM finished_products p WHERE p.total_stock=0 AND p.operations_received AND p.sold_out_operations_state IS NULL
UNION ALL
SELECT 'finished', p.id, v.id, 'store', l.store_id, '本店层级合作价'
FROM store_finished_products l JOIN stores st ON st.id=l.store_id AND st.tenant_id=l.tenant_id
JOIN finished_products p ON p.id=l.finished_product_id JOIN finished_product_variants v ON v.finished_product_id=p.id
LEFT JOIN finished_product_prices tier ON tier.finished_product_id=p.id AND tier.sku_id=v.id AND tier.store_level_id=st.store_level_id
WHERE (l.invalidated_at IS NOT NULL OR p.operations_deleted) AND tier.id IS NULL
UNION ALL
SELECT 'finished', p.id, v.id, 'store', l.store_id, '规格指导价'
FROM store_finished_products l JOIN stores st ON st.id=l.store_id AND st.tenant_id=l.tenant_id
JOIN finished_products p ON p.id=l.finished_product_id JOIN finished_product_variants v ON v.finished_product_id=p.id
LEFT JOIN finished_product_guide_prices guide ON guide.finished_product_id=p.id AND guide.sku_id=v.id
WHERE (l.invalidated_at IS NOT NULL OR p.operations_deleted) AND guide.id IS NULL
UNION ALL
SELECT 'accessory' AS product_type, p.id AS product_id, NULL AS sku_id, 'supply-chain' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM accessory_products p WHERE p.total_stock=0 AND p.sold_out_supply_state IS NULL
UNION ALL
SELECT 'accessory' AS product_type, p.id AS product_id, NULL AS sku_id, 'admin' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM accessory_products p WHERE p.total_stock=0 AND p.operations_received AND p.sold_out_operations_state IS NULL
UNION ALL
SELECT 'accessory', p.id, v.id, 'store', l.store_id, '本店层级合作价'
FROM store_accessory_products l JOIN stores st ON st.id=l.store_id AND st.tenant_id=l.tenant_id
JOIN accessory_products p ON p.id=l.accessory_product_id JOIN accessory_product_variants v ON v.accessory_product_id=p.id
LEFT JOIN accessory_product_prices tier ON tier.accessory_product_id=p.id AND tier.sku_id=v.id AND tier.store_level_id=st.store_level_id
WHERE (l.invalidated_at IS NOT NULL OR p.operations_deleted) AND tier.id IS NULL
UNION ALL
SELECT 'accessory', p.id, v.id, 'store', l.store_id, '规格指导价'
FROM store_accessory_products l JOIN stores st ON st.id=l.store_id AND st.tenant_id=l.tenant_id
JOIN accessory_products p ON p.id=l.accessory_product_id JOIN accessory_product_variants v ON v.accessory_product_id=p.id
LEFT JOIN accessory_product_guide_prices guide ON guide.accessory_product_id=p.id AND guide.sku_id=v.id
WHERE (l.invalidated_at IS NOT NULL OR p.operations_deleted) AND guide.id IS NULL
UNION ALL
SELECT 'slab' AS product_type, p.id AS product_id, NULL AS sku_id, 'supply-chain' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM slab_inventory p WHERE p.stock=0 AND p.sold_out_supply_state IS NULL
UNION ALL
SELECT 'slab' AS product_type, p.id AS product_id, NULL AS sku_id, 'admin' AS source_client,
       NULL AS store_id, '售完前来源状态无可验证记录' AS missing_evidence
FROM slab_inventory p WHERE p.stock=0 AND p.operations_received AND p.sold_out_operations_state IS NULL
ORDER BY product_type, product_id, sku_id, store_id, missing_evidence;

-- For each real holder, identify documented product media that cannot currently resolve to its original asset.
WITH holders AS (
    SELECT 'FINISHED_PRODUCT' AS domain, id AS product_id, 'admin' AS client, NULL AS store_id FROM finished_products WHERE NOT operations_deleted
    UNION ALL SELECT 'ACCESSORY_PRODUCT', id, 'admin', NULL FROM accessory_products WHERE NOT operations_deleted
    UNION ALL SELECT 'SLAB', id, 'admin', NULL FROM slab_inventory WHERE NOT operations_deleted
    UNION ALL SELECT 'FINISHED_PRODUCT', finished_product_id, 'store', store_id FROM store_finished_products
    UNION ALL SELECT 'ACCESSORY_PRODUCT', accessory_product_id, 'store', store_id FROM store_accessory_products
), originals AS (
    SELECT business_domain AS domain,business_id AS product_id,field_key,media_id FROM media_references
    WHERE business_domain IN ('FINISHED_PRODUCT','ACCESSORY_PRODUCT','SLAB')
    UNION SELECT 'FINISHED_PRODUCT',id,'mainImage',main_image_media_id FROM finished_products
    UNION SELECT 'FINISHED_PRODUCT',id,'video',video_media_id FROM finished_products
    UNION SELECT 'ACCESSORY_PRODUCT',id,'mainImage',main_image_media_id FROM accessory_products
    UNION SELECT 'ACCESSORY_PRODUCT',id,'video',video_media_id FROM accessory_products
    UNION SELECT 'SLAB',id,'mainImage',main_image_media_id FROM slab_inventory
    UNION SELECT 'SLAB',id,'scanImage',scan_image_media_id FROM slab_inventory
    UNION SELECT 'SLAB',id,'designImage',design_image_media_id FROM slab_inventory
    UNION SELECT 'SLAB',id,'video',video_media_id FROM slab_inventory
    UNION SELECT 'SLAB',id,'videoCover',video_cover_media_id FROM slab_inventory
)
SELECT h.domain,h.product_id,h.client,h.store_id,o.field_key,o.media_id
FROM holders h JOIN originals o ON o.domain=h.domain AND o.product_id=h.product_id
LEFT JOIN media_assets a ON a.id=o.media_id
LEFT JOIN media_references r ON r.business_domain=o.domain AND r.business_id=o.product_id AND r.field_key=o.field_key AND r.media_id=o.media_id
WHERE o.media_id IS NOT NULL AND (a.id IS NULL OR a.status='deleted' OR r.id IS NULL)
ORDER BY h.domain,h.product_id,h.client,h.store_id,o.field_key;

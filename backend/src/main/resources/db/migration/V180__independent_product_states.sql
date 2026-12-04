-- Merchant codes are display values. SKU identity and pricing keys remain unique.
ALTER TABLE finished_products DROP INDEX uk_finished_products_sku;
ALTER TABLE accessory_products DROP INDEX uk_accessory_products_sku;

ALTER TABLE suppliers
  ADD COLUMN deleted_at DATETIME(6) NULL,
  ADD COLUMN active_name VARCHAR(120) GENERATED ALWAYS AS (IF(deleted_at IS NULL, name, NULL)) STORED,
  DROP INDEX uk_suppliers_owner_name,
  ADD UNIQUE KEY uk_suppliers_active_owner_name (owner_scope, owner_id, active_name);

-- Historical product references keep their category ID even after its last active use.
ALTER TABLE product_categories
  ADD COLUMN deleted_at DATETIME(6) NULL,
  ADD COLUMN active_name VARCHAR(100) GENERATED ALWAYS AS (IF(deleted_at IS NULL, name, NULL)) STORED,
  DROP INDEX uk_product_categories_scope_parent_name,
  ADD UNIQUE KEY uk_product_categories_active_sibling (scope, parent_scope_key, active_name);

ALTER TABLE finished_products
  ADD COLUMN operations_received BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN sold_out_supply_state VARCHAR(24) NULL,
  ADD COLUMN sold_out_operations_state VARCHAR(24) NULL;

-- An existing receipt, local operations event or store selection proves previous holding.
-- A missing historical stock transition is left unknown rather than inferred from today's state.
UPDATE finished_products p
SET operations_received = (NOT p.operations_deleted OR EXISTS (SELECT 1 FROM store_finished_products s WHERE s.finished_product_id = p.id)
      OR EXISTS (SELECT 1 FROM finished_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'admin')),
    sold_out_supply_state = IF(p.total_stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM finished_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'supply-chain'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    sold_out_operations_state = IF(p.total_stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM finished_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'admin'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    updated_at = p.updated_at;

-- Restore the underlying management state only when the last stock-out event proves it.
UPDATE finished_products SET
    source_status = IF(source_status='soldOut', COALESCE(sold_out_supply_state, source_status), source_status),
    status = IF(status='soldOut', COALESCE(sold_out_operations_state, status), status),
    updated_at = updated_at
WHERE total_stock=0 AND (source_status='soldOut' OR status='soldOut');


ALTER TABLE accessory_products
  ADD COLUMN operations_received BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN sold_out_supply_state VARCHAR(24) NULL,
  ADD COLUMN sold_out_operations_state VARCHAR(24) NULL;

-- An existing receipt, local operations event or store selection proves previous holding.
-- A missing historical stock transition is left unknown rather than inferred from today's state.
UPDATE accessory_products p
SET operations_received = (NOT p.operations_deleted OR EXISTS (SELECT 1 FROM store_accessory_products s WHERE s.accessory_product_id = p.id)
      OR EXISTS (SELECT 1 FROM accessory_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'admin')),
    sold_out_supply_state = IF(p.total_stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM accessory_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'supply-chain'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    sold_out_operations_state = IF(p.total_stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM accessory_operation_logs l WHERE l.product_id = p.id AND l.business_client_code = 'admin'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    updated_at = p.updated_at;

-- Restore the underlying management state only when the last stock-out event proves it.
UPDATE accessory_products SET
    source_status = IF(source_status='soldOut', COALESCE(sold_out_supply_state, source_status), source_status),
    status = IF(status='soldOut', COALESCE(sold_out_operations_state, status), status),
    updated_at = updated_at
WHERE total_stock=0 AND (source_status='soldOut' OR status='soldOut');


ALTER TABLE slab_inventory
  ADD COLUMN operations_received BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN sold_out_supply_state VARCHAR(24) NULL,
  ADD COLUMN sold_out_operations_state VARCHAR(24) NULL;

-- An existing receipt, local operations event or store selection proves previous holding.
-- A missing historical stock transition is left unknown rather than inferred from today's state.
UPDATE slab_inventory p
SET operations_received = (NOT p.operations_deleted
      OR EXISTS (SELECT 1 FROM slab_operation_logs l WHERE l.slab_id = p.id AND l.business_client_code = 'admin')),
    sold_out_supply_state = IF(p.stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM slab_operation_logs l WHERE l.slab_id = p.id AND l.business_client_code = 'supply-chain'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    sold_out_operations_state = IF(p.stock = 0,
      (SELECT IF(l.before_status IN ('warehouse','selling','recycle'), l.before_status, NULL) FROM slab_operation_logs l WHERE l.slab_id = p.id AND l.business_client_code = 'admin'
         AND l.after_status = 'soldOut' AND NOT (l.before_status <=> 'soldOut')
         ORDER BY l.operated_at DESC, l.id DESC LIMIT 1), NULL),
    updated_at = p.updated_at;

-- Restore the underlying management state only when the last stock-out event proves it.
UPDATE slab_inventory SET
    source_status = IF(source_status='soldOut', COALESCE(sold_out_supply_state, source_status), source_status),
    status = IF(status='soldOut', COALESCE(sold_out_operations_state, status), status),
    updated_at = updated_at
WHERE stock=0 AND (source_status='soldOut' OR status='soldOut');

-- A frozen operations snapshot includes the original product, SKU, pricing level and pricing mode.
-- Restore only missing, attributable rows for products still held by a store. Never rewrite a store sale price.
INSERT INTO finished_product_guide_prices
  (finished_product_id, sku_id, variant_label, price_coefficient, cost_price, price, price_source)
SELECT p.id, v.id, v.variant_label, h.coefficient, h.cost, h.amount, h.mode
FROM finished_products p
JOIN JSON_TABLE(p.operations_invalidated_snapshot, '$.guidePrices[*]' COLUMNS (
  sku BIGINT PATH '$.skuId', coefficient DECIMAL(7,4) PATH '$.priceCoefficient',
  cost DECIMAL(12,2) PATH '$.costPrice', amount DECIMAL(12,2) PATH '$.price',
  mode VARCHAR(20) PATH '$.priceSource')) h ON TRUE
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.id=h.sku
LEFT JOIN finished_product_guide_prices current_price ON current_price.finished_product_id=p.id AND current_price.sku_id=v.id
WHERE p.operations_deleted AND p.operations_invalidated_at IS NOT NULL
  AND JSON_EXTRACT(p.operations_invalidated_snapshot,'$.id')=p.id AND current_price.id IS NULL
  AND EXISTS (SELECT 1 FROM store_finished_products l WHERE l.finished_product_id=p.id)
  AND h.coefficient >= 0 AND h.cost >= 0 AND h.amount >= 0 AND h.mode IN ('manual','auto');

INSERT INTO finished_product_prices
  (finished_product_id, sku_id, variant_label, store_level_id, store_level_name,
   price_coefficient, cost_price, price, price_source, source_configuration_id)
SELECT p.id, v.id, v.variant_label, level.id, h.level_name, h.coefficient, h.cost, h.amount, h.mode, h.config_id
FROM finished_products p
JOIN JSON_TABLE(p.operations_invalidated_snapshot, '$.markupPrices[*]' COLUMNS (
  sku BIGINT PATH '$.skuId', level_id BIGINT PATH '$.storeLevelId', level_name VARCHAR(120) PATH '$.storeLevelName',
  coefficient DECIMAL(7,4) PATH '$.priceCoefficient', cost DECIMAL(12,2) PATH '$.costPrice',
  amount DECIMAL(12,2) PATH '$.price', mode VARCHAR(20) PATH '$.priceSource',
  config_id BIGINT PATH '$.sourceConfigurationId')) h ON TRUE
JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.id=h.sku
JOIN store_levels level ON level.id=h.level_id
LEFT JOIN finished_markup_configurations config ON config.id=h.config_id AND config.store_level_id=h.level_id
LEFT JOIN finished_product_prices current_price ON current_price.finished_product_id=p.id AND current_price.sku_id=v.id AND current_price.store_level_id=level.id
WHERE p.operations_deleted AND p.operations_invalidated_at IS NOT NULL
  AND JSON_EXTRACT(p.operations_invalidated_snapshot,'$.id')=p.id AND current_price.id IS NULL
  AND EXISTS (SELECT 1 FROM store_finished_products l JOIN stores st ON st.id=l.store_id
              WHERE l.finished_product_id=p.id AND st.store_level_id=level.id)
  AND h.level_name IS NOT NULL AND h.coefficient >= 0 AND h.cost >= 0 AND h.amount >= 0
  AND ((h.mode='manual' AND h.config_id IS NULL) OR (h.mode='auto' AND config.id IS NOT NULL));

-- A frozen operations snapshot includes the original product, SKU, pricing level and pricing mode.
-- Restore only missing, attributable rows for products still held by a store. Never rewrite a store sale price.
INSERT INTO accessory_product_guide_prices
  (accessory_product_id, sku_id, variant_label, price_coefficient, cost_price, price, price_source)
SELECT p.id, v.id, v.variant_label, h.coefficient, h.cost, h.amount, h.mode
FROM accessory_products p
JOIN JSON_TABLE(p.operations_invalidated_snapshot, '$.guidePrices[*]' COLUMNS (
  sku BIGINT PATH '$.skuId', coefficient DECIMAL(7,4) PATH '$.priceCoefficient',
  cost DECIMAL(12,2) PATH '$.costPrice', amount DECIMAL(12,2) PATH '$.price',
  mode VARCHAR(20) PATH '$.priceSource')) h ON TRUE
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.id=h.sku
LEFT JOIN accessory_product_guide_prices current_price ON current_price.accessory_product_id=p.id AND current_price.sku_id=v.id
WHERE p.operations_deleted AND p.operations_invalidated_at IS NOT NULL
  AND JSON_EXTRACT(p.operations_invalidated_snapshot,'$.id')=p.id AND current_price.id IS NULL
  AND EXISTS (SELECT 1 FROM store_accessory_products l WHERE l.accessory_product_id=p.id)
  AND h.coefficient >= 0 AND h.cost >= 0 AND h.amount >= 0 AND h.mode IN ('manual','auto');

INSERT INTO accessory_product_prices
  (accessory_product_id, sku_id, variant_label, store_level_id, store_level_name,
   price_coefficient, cost_price, price, price_source, source_configuration_id)
SELECT p.id, v.id, v.variant_label, level.id, h.level_name, h.coefficient, h.cost, h.amount, h.mode, h.config_id
FROM accessory_products p
JOIN JSON_TABLE(p.operations_invalidated_snapshot, '$.markupPrices[*]' COLUMNS (
  sku BIGINT PATH '$.skuId', level_id BIGINT PATH '$.storeLevelId', level_name VARCHAR(120) PATH '$.storeLevelName',
  coefficient DECIMAL(7,4) PATH '$.priceCoefficient', cost DECIMAL(12,2) PATH '$.costPrice',
  amount DECIMAL(12,2) PATH '$.price', mode VARCHAR(20) PATH '$.priceSource',
  config_id BIGINT PATH '$.sourceConfigurationId')) h ON TRUE
JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.id=h.sku
JOIN store_levels level ON level.id=h.level_id
LEFT JOIN accessory_markup_configurations config ON config.id=h.config_id AND config.store_level_id=h.level_id
LEFT JOIN accessory_product_prices current_price ON current_price.accessory_product_id=p.id AND current_price.sku_id=v.id AND current_price.store_level_id=level.id
WHERE p.operations_deleted AND p.operations_invalidated_at IS NOT NULL
  AND JSON_EXTRACT(p.operations_invalidated_snapshot,'$.id')=p.id AND current_price.id IS NULL
  AND EXISTS (SELECT 1 FROM store_accessory_products l JOIN stores st ON st.id=l.store_id
              WHERE l.accessory_product_id=p.id AND st.store_level_id=level.id)
  AND h.level_name IS NOT NULL AND h.coefficient >= 0 AND h.cost >= 0 AND h.amount >= 0
  AND ((h.mode='manual' AND h.config_id IS NULL) OR (h.mode='auto' AND config.id IS NOT NULL));

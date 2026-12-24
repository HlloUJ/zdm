-- Zero physical stock and permission to sell are independent.
-- A sold-out item stays in that tab until an explicit supply-side action.
ALTER TABLE finished_product_variants ADD COLUMN allow_oversell BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE finished_products ADD COLUMN supply_sold_out BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE finished_products SET supply_sold_out = TRUE, updated_at = updated_at
WHERE source_status = 'soldOut' OR (source_status IN ('warehouse', 'selling') AND total_stock = 0);

ALTER TABLE accessory_product_variants ADD COLUMN allow_oversell BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accessory_products ADD COLUMN supply_sold_out BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE accessory_products SET supply_sold_out = TRUE, updated_at = updated_at
WHERE source_status = 'soldOut' OR (source_status IN ('warehouse', 'selling') AND total_stock = 0);

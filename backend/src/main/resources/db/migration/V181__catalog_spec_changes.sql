-- A task belongs either to operations (listing_id=0) or to one store listing.
-- No live SKU foreign key: removed SKU snapshots outlive the source row.
CREATE TABLE catalog_spec_tasks (
  product_kind VARCHAR(16) NOT NULL,
  product_id BIGINT NOT NULL,
  listing_id BIGINT NOT NULL,
  tenant_id BIGINT NULL,
  store_id BIGINT NULL,
  sku_id BIGINT NOT NULL,
  task_state VARCHAR(12) NOT NULL,
  snapshot JSON NULL,
  PRIMARY KEY (product_kind, product_id, listing_id, sku_id),
  INDEX idx_catalog_spec_listing (product_kind, listing_id, product_id),
  INDEX idx_catalog_spec_scope (tenant_id,store_id),
  CHECK ((listing_id=0 AND tenant_id IS NULL AND store_id IS NULL) OR (listing_id>0 AND tenant_id IS NOT NULL AND store_id IS NOT NULL)),
  CHECK (task_state IN ('pricing','removed'))
);

ALTER TABLE finished_products
  ADD first_shelved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD spec_revision BIGINT NOT NULL DEFAULT 0,
  ADD operations_spec_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE store_finished_products ADD spec_revision BIGINT NOT NULL DEFAULT 0;

-- Receipt survives returning to warehouse or recycling. Historical transitions
-- also cover records whose current management state no longer shows a listing.
UPDATE finished_products p SET first_shelved=TRUE, updated_at=p.updated_at
WHERE operations_received OR NOT operations_deleted OR source_status='selling'
   OR sold_out_supply_state='selling' OR operations_invalidated_at IS NOT NULL
   OR EXISTS (SELECT 1 FROM finished_operation_logs l WHERE l.product_id=p.id
              AND l.business_client_code='supply-chain'
              AND (l.before_status='selling' OR l.after_status='selling'))
   OR EXISTS (SELECT 1 FROM store_finished_products l WHERE l.finished_product_id=p.id);

ALTER TABLE accessory_products
  ADD first_shelved BOOLEAN NOT NULL DEFAULT FALSE,
  ADD spec_revision BIGINT NOT NULL DEFAULT 0,
  ADD operations_spec_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE store_accessory_products ADD spec_revision BIGINT NOT NULL DEFAULT 0;

-- Receipt survives returning to warehouse or recycling. Historical transitions
-- also cover records whose current management state no longer shows a listing.
UPDATE accessory_products p SET first_shelved=TRUE, updated_at=p.updated_at
WHERE operations_received OR NOT operations_deleted OR source_status='selling'
   OR sold_out_supply_state='selling' OR operations_invalidated_at IS NOT NULL
   OR EXISTS (SELECT 1 FROM accessory_operation_logs l WHERE l.product_id=p.id
              AND l.business_client_code='supply-chain'
              AND (l.before_status='selling' OR l.after_status='selling'))
   OR EXISTS (SELECT 1 FROM store_accessory_products l WHERE l.accessory_product_id=p.id);

CREATE TABLE catalog_spec_history_review (
  product_kind VARCHAR(16) NOT NULL,
  product_id BIGINT NOT NULL,
  PRIMARY KEY (product_kind, product_id)
);

INSERT INTO catalog_spec_history_review (product_kind,product_id)
SELECT 'finished',p.id FROM finished_products p
WHERE NOT p.first_shelved AND NOT EXISTS (
  SELECT 1 FROM finished_operation_logs l WHERE l.product_id=p.id
  AND l.business_client_code='supply-chain' AND l.operation_type='CREATE' AND l.after_status='warehouse'
);

INSERT INTO catalog_spec_history_review (product_kind,product_id)
SELECT 'accessory',p.id FROM accessory_products p
WHERE NOT p.first_shelved AND NOT EXISTS (
  SELECT 1 FROM accessory_operation_logs l WHERE l.product_id=p.id
  AND l.business_client_code='supply-chain' AND l.operation_type='CREATE' AND l.after_status='warehouse'
);

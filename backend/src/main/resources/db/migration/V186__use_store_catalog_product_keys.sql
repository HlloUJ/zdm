-- The separate offline cutover resets only the authorised store product domains.
-- An ordinary application upgrade against a populated database must stop before any schema change.
CREATE TEMPORARY TABLE require_store_product_reset_before_v186 (
  ready BOOLEAN NOT NULL, CONSTRAINT require_explicit_store_product_reset CHECK (ready = TRUE)
);
INSERT INTO require_store_product_reset_before_v186
SELECT NOT (
  EXISTS(SELECT 1 FROM store_finished_products) OR EXISTS(SELECT 1 FROM store_accessory_products)
  OR EXISTS(SELECT 1 FROM store_finished_operation_logs) OR EXISTS(SELECT 1 FROM store_accessory_operation_logs)
  OR EXISTS(SELECT 1 FROM store_finished_sale_prices) OR EXISTS(SELECT 1 FROM store_accessory_sale_prices)
  OR EXISTS(SELECT 1 FROM store_bundles) OR EXISTS(SELECT 1 FROM store_bundle_members)
  OR EXISTS(SELECT 1 FROM store_selection_items) OR EXISTS(SELECT 1 FROM store_selection_batches)
  OR EXISTS(SELECT 1 FROM store_selection_batch_items)
  OR EXISTS(SELECT 1 FROM catalog_spec_tasks WHERE listing_id <> 0)
  OR EXISTS(SELECT 1 FROM product_state_activity WHERE business_client_code = 'store' AND kind IN ('store-finished','store-accessory'))
  OR EXISTS(SELECT 1 FROM media_references WHERE business_domain IN
    ('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION','STORE_FINISHED_PRODUCT_LOG','STORE_ACCESSORY_PRODUCT_LOG'))
);
DROP TEMPORARY TABLE require_store_product_reset_before_v186;

ALTER TABLE store_finished_sale_prices DROP FOREIGN KEY fk_store_sale_listing;
ALTER TABLE store_accessory_sale_prices DROP FOREIGN KEY accessory_fk_store_sale_listing;

ALTER TABLE store_finished_products
  DROP PRIMARY KEY, DROP COLUMN id, DROP INDEX uk_store_finished_product_generation,
  ADD PRIMARY KEY (store_id,finished_product_id),
  MODIFY created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  ADD edit_version CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;
ALTER TABLE store_accessory_products
  DROP PRIMARY KEY, DROP COLUMN id, DROP INDEX uk_store_accessory_product_generation,
  ADD PRIMARY KEY (store_id,accessory_product_id),
  MODIFY created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  ADD edit_version CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;

ALTER TABLE store_finished_sale_prices
  DROP PRIMARY KEY, DROP COLUMN listing_id, ADD store_id BIGINT NOT NULL, ADD product_id BIGINT NOT NULL,
  ADD PRIMARY KEY (store_id,product_id,sku_id),
  ADD CONSTRAINT fk_finished_sale_store_product FOREIGN KEY (store_id,product_id)
    REFERENCES store_finished_products(store_id,finished_product_id) ON DELETE CASCADE;
ALTER TABLE store_accessory_sale_prices
  DROP PRIMARY KEY, DROP COLUMN listing_id, ADD store_id BIGINT NOT NULL, ADD product_id BIGINT NOT NULL,
  ADD PRIMARY KEY (store_id,product_id,sku_id),
  ADD CONSTRAINT fk_accessory_sale_store_product FOREIGN KEY (store_id,product_id)
    REFERENCES store_accessory_products(store_id,accessory_product_id) ON DELETE CASCADE;

ALTER TABLE store_finished_operation_logs DROP COLUMN listing_id;
ALTER TABLE store_accessory_operation_logs DROP COLUMN listing_id;
ALTER TABLE store_selection_batch_items DROP COLUMN listing_id;
ALTER TABLE store_bundle_members
  DROP PRIMARY KEY, DROP INDEX ix_bundle_member_lookup, DROP COLUMN record_id,
  ADD PRIMARY KEY(bundle_id,member_type,product_id), ADD INDEX ix_bundle_member_lookup(member_type,product_id,bundle_id);

ALTER TABLE product_state_activity
  ADD store_id BIGINT NOT NULL DEFAULT 0,
  DROP PRIMARY KEY, ADD PRIMARY KEY(kind,business_client_code,store_id,record_id),
  ADD CONSTRAINT chk_state_store_scope CHECK (
    (business_client_code='store' AND kind IN ('store-finished','store-accessory') AND store_id>0) OR
    ((business_client_code<>'store' OR kind NOT IN ('store-finished','store-accessory')) AND store_id=0)
  );

-- All surviving tasks belong to operations. Keep their product, SKU and archived details.
ALTER TABLE catalog_spec_tasks DROP CHECK catalog_spec_tasks_chk_1;
UPDATE catalog_spec_tasks SET store_id=0 WHERE listing_id=0 AND store_id IS NULL;
ALTER TABLE catalog_spec_tasks DROP PRIMARY KEY, DROP INDEX idx_catalog_spec_listing, DROP COLUMN listing_id,
  MODIFY store_id BIGINT NOT NULL DEFAULT 0, ADD PRIMARY KEY(product_kind,product_id,store_id,sku_id),
  ADD CONSTRAINT chk_spec_task_store CHECK ((store_id=0 AND tenant_id IS NULL) OR (store_id>0 AND tenant_id IS NOT NULL));

ALTER TABLE media_references
  ADD product_store_scope BIGINT GENERATED ALWAYS AS (CASE WHEN business_domain IN
      ('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION') THEN COALESCE(store_id,0) ELSE 0 END) STORED,
  ADD CONSTRAINT chk_media_product_store CHECK (business_domain NOT IN
      ('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION') OR (store_id IS NOT NULL AND store_id>0)),
  DROP INDEX uk_media_references_business_field,
  ADD UNIQUE KEY uk_media_references_business_field(business_domain,business_id,product_store_scope,field_key);

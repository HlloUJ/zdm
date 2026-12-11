-- Run with application writers stopped, after backing up this exact database.
-- @reset_store_product_database must be set by the explicit cutover entry point.
CREATE TEMPORARY TABLE store_product_reset_guard (
  authorised BOOLEAN NOT NULL, CHECK(authorised=TRUE)
);
INSERT INTO store_product_reset_guard SELECT
  BINARY DATABASE() = BINARY @reset_store_product_database
  AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
       AND table_name IN ('store_finished_products','store_accessory_products') AND column_name='id')=2
  AND NOT EXISTS(SELECT 1 FROM flyway_schema_history WHERE version='186' AND success);
START TRANSACTION;
CREATE TEMPORARY TABLE released_store_product_media (media_id BIGINT PRIMARY KEY);
INSERT INTO released_store_product_media
SELECT DISTINCT media_id FROM media_references WHERE business_domain IN
  ('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION','STORE_FINISHED_PRODUCT_LOG','STORE_ACCESSORY_PRODUCT_LOG');
DELETE FROM media_references WHERE business_domain IN
  ('STORE_FINISHED_INVALIDATION','STORE_ACCESSORY_INVALIDATION','STORE_FINISHED_PRODUCT_LOG','STORE_ACCESSORY_PRODUCT_LOG');
-- Apply the same last-reference timestamp rule as MediaRetentionService.released().
UPDATE media_assets a JOIN released_store_product_media m ON a.id=m.media_id
SET a.unreferenced_since=COALESCE(a.unreferenced_since,CURRENT_TIMESTAMP), a.updated_at=a.updated_at
WHERE a.unreferenced_since IS NULL AND NOT EXISTS
  (SELECT 1 FROM media_references r WHERE r.media_id=a.id AND r.reference_kind IN ('BUSINESS','PREVIEW'));
DELETE FROM store_bundle_members;
DELETE FROM store_bundles;
DELETE FROM store_selection_batch_items;
DELETE FROM store_selection_batches;
DELETE FROM store_selection_items;
DELETE FROM catalog_spec_tasks WHERE listing_id<>0;
DELETE FROM product_state_activity WHERE kind IN ('store-finished','store-accessory') AND business_client_code='store';
DELETE FROM store_finished_operation_logs;
DELETE FROM store_accessory_operation_logs;
DELETE FROM store_finished_sale_prices;
DELETE FROM store_accessory_sale_prices;
DELETE FROM store_finished_products;
DELETE FROM store_accessory_products;
COMMIT;
DROP TEMPORARY TABLE released_store_product_media;
DROP TEMPORARY TABLE store_product_reset_guard;

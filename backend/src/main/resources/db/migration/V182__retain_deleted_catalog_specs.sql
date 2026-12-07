ALTER TABLE finished_product_variants
  ADD COLUMN spec_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN deleted_snapshot JSON NULL;
ALTER TABLE accessory_product_variants
  ADD COLUMN spec_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN deleted_snapshot JSON NULL;

ALTER TABLE catalog_spec_tasks
  ADD COLUMN handled BOOLEAN NOT NULL DEFAULT FALSE;

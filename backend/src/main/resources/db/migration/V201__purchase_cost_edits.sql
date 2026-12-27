-- Only actual cost edits have an operator. Do not attribute old costs to the product creator.
ALTER TABLE finished_product_variants
  ADD COLUMN cost_revision BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN cost_modified_by VARCHAR(255) NULL,
  ADD COLUMN cost_modified_at DATETIME(6) NULL;
ALTER TABLE accessory_product_variants
  ADD COLUMN cost_revision BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN cost_modified_by VARCHAR(255) NULL,
  ADD COLUMN cost_modified_at DATETIME(6) NULL;
ALTER TABLE slab_inventory
  ADD COLUMN cost_revision BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN cost_modified_by VARCHAR(255) NULL,
  ADD COLUMN cost_modified_at DATETIME(6) NULL;

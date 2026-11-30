-- Only records present at cutover are mapped. Normal creation does not consult this table.
CREATE TABLE catalog_id_migration (
  type_code TINYINT NOT NULL,
  old_id BIGINT NOT NULL,
  new_id BIGINT NOT NULL,
  minute_source VARCHAR(16) NOT NULL,
  applied BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (type_code BETWEEN 1 AND 5 AND new_id > 0 AND MOD(new_id DIV 1000,10) = type_code),
  CHECK (minute_source IN ('original','migration')),
  PRIMARY KEY (type_code, old_id),
  UNIQUE KEY uq_catalog_migration_new_id (new_id)
) ENGINE=InnoDB;

-- The old ascending SKU ID was also the display order and selected the summary price.
ALTER TABLE finished_product_variants ADD COLUMN sku_order BIGINT NOT NULL DEFAULT 0;
ALTER TABLE accessory_product_variants ADD COLUMN sku_order BIGINT NOT NULL DEFAULT 0;

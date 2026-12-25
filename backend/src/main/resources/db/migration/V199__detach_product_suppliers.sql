-- Remove only the former product-level links. Supplier profiles, supply types
-- and historical operation-log snapshots remain independent of the catalog.
ALTER TABLE finished_products
  DROP FOREIGN KEY fk_finished_products_supplier,
  DROP INDEX idx_finished_products_supplier_status,
  DROP COLUMN supplier_id;

ALTER TABLE accessory_products
  DROP FOREIGN KEY fk_accessory_products_supplier,
  DROP INDEX idx_accessory_products_supplier_status,
  DROP COLUMN supplier_id;

ALTER TABLE slab_inventory
  DROP FOREIGN KEY fk_slab_inventory_supplier,
  DROP COLUMN supplier_id;

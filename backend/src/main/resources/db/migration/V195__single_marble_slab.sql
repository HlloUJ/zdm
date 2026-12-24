-- Existing slabs may have no known source block. Preserve their identities, timestamps and zero stock.
ALTER TABLE slab_inventory
  ADD COLUMN block_no VARCHAR(100) NULL AFTER serial_no,
  DROP INDEX uk_slab_inventory_serial_no,
  ADD INDEX idx_slab_inventory_serial_no (serial_no);

UPDATE slab_inventory SET stock = 1, updated_at = updated_at WHERE stock > 1;

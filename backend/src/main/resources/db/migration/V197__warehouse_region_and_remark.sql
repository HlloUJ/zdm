-- Keep the original address text intact. Existing rows have no inferred region.
ALTER TABLE supply_warehouses
  ADD COLUMN region_code CHAR(6) NULL AFTER code,
  ADD COLUMN region VARCHAR(160) NULL AFTER region_code,
  MODIFY COLUMN remark VARCHAR(200) NOT NULL DEFAULT '';

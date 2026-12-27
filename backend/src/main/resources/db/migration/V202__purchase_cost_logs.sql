-- Independent supply-chain history. A record describes one committed SKU or slab edit.
-- IDs and names are snapshots, with no ownership of product, account or media lifecycles.
CREATE TABLE purchase_cost_logs (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_kind VARCHAR(16) NOT NULL,
  product_id BIGINT NOT NULL,
  product_created_by_account_id BIGINT NULL,
  product_name TEXT NOT NULL,
  sku_id BIGINT NULL,
  variant_label TEXT NULL,
  serial_no VARCHAR(255) NULL,
  length_mm DECIMAL(12,2) NULL,
  width_mm DECIMAL(12,2) NULL,
  thickness_mm DECIMAL(12,2) NULL,
  before_cost DECIMAL(12,2) NULL,
  after_cost DECIMAL(12,2) NOT NULL,
  operator_account_id BIGINT NOT NULL,
  operator_name VARCHAR(255) NOT NULL,
  operated_at DATETIME(6) NOT NULL,
  INDEX ix_purchase_cost_time (product_kind, operated_at, id),
  INDEX ix_purchase_cost_owner (product_kind, product_created_by_account_id, operated_at, id),
  INDEX ix_purchase_cost_product (product_kind, product_id),
  INDEX ix_purchase_cost_sku (product_kind, sku_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

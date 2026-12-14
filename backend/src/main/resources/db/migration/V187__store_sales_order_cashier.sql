ALTER TABLE store_sales_orders
  MODIFY customer_name VARCHAR(100) NULL,
  ADD COLUMN created_by_account_id BIGINT NULL,
  ADD COLUMN updated_at DATETIME(3) NULL,
  ADD COLUMN order_note VARCHAR(200) NOT NULL DEFAULT '',
  ADD COLUMN cashier_request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY uk_store_cashier_request (tenant_id, store_id, created_by_account_id, cashier_request_id);

UPDATE store_sales_orders SET updated_at = GREATEST(created_at, status_at);

ALTER TABLE store_sales_orders
  MODIFY updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3);

ALTER TABLE store_sales_order_lines
  ADD COLUMN source_type VARCHAR(12) NULL,
  ADD COLUMN source_product_id BIGINT NULL,
  ADD COLUMN source_sku_id BIGINT NULL,
  ADD COLUMN image_id BIGINT NULL,
  ADD COLUMN manual_entry BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN customized BOOLEAN NOT NULL DEFAULT FALSE;

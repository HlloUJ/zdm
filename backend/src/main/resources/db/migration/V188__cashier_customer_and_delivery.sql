-- Existing sales have no reliable customer association. Keep their snapshots unchanged.
ALTER TABLE store_sales_orders
  ADD COLUMN customer_id BIGINT NULL,
  ADD COLUMN recipient_name VARCHAR(80) NULL,
  ADD COLUMN recipient_phone VARCHAR(80) NULL,
  ADD COLUMN delivery_region_code CHAR(6) NULL,
  ADD COLUMN delivery_region VARCHAR(160) NULL,
  ADD COLUMN delivery_detail VARCHAR(500) NULL,
  ADD KEY idx_sales_customer (customer_id, tenant_id, store_id, owner_account_id),
  ADD CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id) REFERENCES store_customers(id) ON DELETE SET NULL;

ALTER TABLE store_customers
  ADD KEY idx_cashier_contact (tenant_id, store_id, owner_account_id, phone);

-- The single pending -> confirmed event belongs to the order and shares its exit lifecycle.
ALTER TABLE store_sales_orders
  ADD COLUMN confirmed_at DATETIME(3) NULL,
  ADD COLUMN confirmed_by_account_id BIGINT NULL,
  ADD COLUMN confirmed_amount DECIMAL(16,2) NULL,
  ADD COLUMN confirmation_log JSON NULL;

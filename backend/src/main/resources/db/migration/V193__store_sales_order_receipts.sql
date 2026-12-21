-- Existing net_received_amount is the opening balance. Never invent historical receipts.
CREATE TABLE store_sales_order_receipts (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  store_id BIGINT NOT NULL,
  order_id BIGINT NOT NULL,
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  payment_name_id BIGINT NOT NULL,
  payment_name_version BIGINT NOT NULL,
  payment_name VARCHAR(10) NOT NULL,
  channel VARCHAR(16) NOT NULL,
  amount DECIMAL(16,2) NOT NULL,
  received_at DATETIME NOT NULL,
  remark VARCHAR(200) NOT NULL,
  created_by_account_id BIGINT NOT NULL,
  creator_name VARCHAR(100) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_receipt_item (order_id,request_id,payment_name_id),
  KEY idx_receipt_store (store_id,tenant_id,id),
  CONSTRAINT fk_receipt_order FOREIGN KEY (order_id) REFERENCES store_sales_orders(id),
  CONSTRAINT chk_receipt_amount CHECK (amount > 0)
);

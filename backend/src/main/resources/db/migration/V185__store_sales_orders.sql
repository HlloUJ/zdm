CREATE TABLE store_sales_orders (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  tenant_id BIGINT NOT NULL,
  store_id BIGINT NOT NULL,
  order_no VARCHAR(80) NOT NULL,
  status VARCHAR(16) NOT NULL,
  customer_name VARCHAR(100) NOT NULL,
  customer_phone VARCHAR(40) NOT NULL DEFAULT '',
  owner_account_id BIGINT NOT NULL,
  owner_name VARCHAR(100) NOT NULL,
  creator_name VARCHAR(100) NOT NULL,
  total_amount DECIMAL(16, 2) NOT NULL,
  net_received_amount DECIMAL(16, 2) NOT NULL DEFAULT 0,
  due_date DATE NULL,
  created_at DATETIME(3) NOT NULL,
  status_at DATETIME(3) NOT NULL,
  UNIQUE KEY uk_store_sales_order_no (order_no),
  KEY idx_store_sales_orders_status (tenant_id, store_id, status, status_at, id),
  KEY idx_store_sales_orders_owner (tenant_id, store_id, owner_account_id, status, status_at, id),
  KEY idx_store_sales_orders_exit (store_id, id),
  CONSTRAINT chk_store_sales_orders_status CHECK (status IN ('pending', 'confirmed', 'shipped', 'completed', 'cancelled'))
);

CREATE TABLE store_sales_order_lines (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  order_id BIGINT NOT NULL,
  sku VARCHAR(100) NOT NULL,
  product_name VARCHAR(200) NOT NULL,
  specification VARCHAR(500) NOT NULL DEFAULT '',
  unit VARCHAR(20) NOT NULL DEFAULT '',
  image_url VARCHAR(1024) NULL,
  unit_price DECIMAL(16, 2) NOT NULL,
  line_amount DECIMAL(16, 2) NOT NULL,
  quantity INT NOT NULL,
  cancelled_quantity INT NOT NULL DEFAULT 0,
  shipped_quantity INT NOT NULL DEFAULT 0,
  reserved_quantity INT NOT NULL DEFAULT 0,
  KEY idx_store_sales_order_lines_order (order_id, id),
  CONSTRAINT fk_store_sales_order_lines_order FOREIGN KEY (order_id) REFERENCES store_sales_orders (id),
  CONSTRAINT chk_store_sales_order_lines_quantity CHECK (
    quantity > 0 AND cancelled_quantity BETWEEN 0 AND quantity AND shipped_quantity >= 0 AND reserved_quantity >= 0
  )
);

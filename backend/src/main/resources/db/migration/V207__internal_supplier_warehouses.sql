-- The store determines the tenant. No supplier record or inventory balance is created.
CREATE TABLE internal_supplier_warehouses (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT NOT NULL,
  name VARCHAR(80) NOT NULL DEFAULT '',
  code VARCHAR(40) NOT NULL DEFAULT '',
  region_code CHAR(6) NOT NULL,
  region VARCHAR(160) NOT NULL,
  address VARCHAR(200) NOT NULL,
  manager VARCHAR(80) NOT NULL DEFAULT '',
  contact_phone VARCHAR(40) NOT NULL DEFAULT '',
  remark VARCHAR(200) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'enabled',
  created_by_account_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_internal_warehouse_store FOREIGN KEY (store_id) REFERENCES stores (id),
  CONSTRAINT chk_internal_warehouse_status CHECK (status IN ('enabled', 'disabled')),
  UNIQUE KEY uk_internal_warehouse_code (store_id, (NULLIF(code, ''))),
  UNIQUE KEY uk_internal_warehouse_name (store_id, (NULLIF(name, ''))),
  KEY idx_internal_warehouse_created (created_at, id),
  KEY idx_internal_warehouse_creator (created_by_account_id, created_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

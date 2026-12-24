-- Physical supply-chain locations. Product publication states and stock remain independent.
CREATE TABLE supply_warehouses (
  id BIGINT NOT NULL AUTO_INCREMENT,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(40) NOT NULL,
  address VARCHAR(200) NOT NULL,
  manager VARCHAR(80) NOT NULL DEFAULT '',
  contact_phone VARCHAR(40) NOT NULL DEFAULT '',
  remark VARCHAR(100) NOT NULL DEFAULT '',
  status VARCHAR(16) NOT NULL DEFAULT 'enabled',
  created_by_account_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uk_supply_warehouse_code (code),
  KEY idx_supply_warehouse_created (created_at, id),
  KEY idx_supply_warehouse_creator (created_by_account_id, created_at, id),
  CONSTRAINT chk_supply_warehouse_status CHECK (status IN ('enabled', 'disabled'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

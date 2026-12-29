-- No opening balance is inferred from catalog quantities or sales orders.
CREATE TABLE supply_inventory_balances (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_kind VARCHAR(12) NOT NULL,
  sku_id BIGINT NOT NULL,
  site_ref VARCHAR(440) COLLATE utf8mb4_bin NOT NULL,
  site_name VARCHAR(220) NOT NULL,
  place VARCHAR(20) NOT NULL,
  custodian VARCHAR(80) NOT NULL,
  site_address VARCHAR(360) NOT NULL,
  contact_name VARCHAR(100) NOT NULL,
  contact_phone VARCHAR(40) NOT NULL,
  -- Empty provider denotes purchased goods. A nonempty provider identifies one supplier.
  provider_ref VARCHAR(80) NOT NULL,
  provider_name VARCHAR(120) NOT NULL,
  quantity INT NOT NULL CHECK (quantity >= 0),
  UNIQUE KEY uk_inventory_position (product_kind,sku_id,site_ref,provider_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Only explicit allocations at the position level count as holds.
CREATE TABLE supply_inventory_holds (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  balance_id BIGINT NOT NULL,
  order_no VARCHAR(80) NOT NULL,
  order_store VARCHAR(120) NOT NULL,
  responsible VARCHAR(100) NOT NULL,
  phone VARCHAR(40) NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  UNIQUE KEY uk_inventory_order (balance_id,order_no),
  FOREIGN KEY (balance_id) REFERENCES supply_inventory_balances(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE supply_inventory_changes (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  product_kind VARCHAR(12) NOT NULL,
  sku_id BIGINT NOT NULL,
  balance_id BIGINT NOT NULL,
  action VARCHAR(10) NOT NULL,
  purchase_quantity INT CHECK (purchase_quantity > 0),
  purchased_before BOOLEAN,
  provider_name VARCHAR(120) NOT NULL,
  site_name VARCHAR(220) NOT NULL,
  site_before INT NOT NULL,
  site_after INT NOT NULL,
  target_id BIGINT,
  target_name VARCHAR(220),
  target_before INT,
  target_after INT,
  note VARCHAR(200) NOT NULL,
  operator_account_id BIGINT NOT NULL,
  operator_name VARCHAR(100) NOT NULL,
  operated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_inventory_log (product_kind,sku_id,id),
  FOREIGN KEY (balance_id) REFERENCES supply_inventory_balances(id),
  FOREIGN KEY (target_id) REFERENCES supply_inventory_balances(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Retain the old unallocated figures for reconciliation. They carry neither a physical
-- location nor a supplier and must never generate receipts or phantom reservations.
CREATE TABLE supply_inventory_opening_archive (
  product_kind VARCHAR(12) NOT NULL,
  product_id BIGINT NOT NULL,
  sku_id BIGINT NOT NULL,
  quantity INT,
  product_total INT,
  PRIMARY KEY (product_kind,product_id,sku_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO supply_inventory_opening_archive
SELECT 'finished',p.id,COALESCE(v.id,0),v.stock,p.total_stock
FROM finished_products p LEFT JOIN finished_product_variants v ON v.finished_product_id=p.id AND v.spec_deleted=FALSE
WHERE COALESCE(p.total_stock,0)<>0 OR COALESCE(v.stock,0)<>0;
INSERT INTO supply_inventory_opening_archive
SELECT 'accessory',p.id,COALESCE(v.id,0),v.stock,p.total_stock
FROM accessory_products p LEFT JOIN accessory_product_variants v ON v.accessory_product_id=p.id AND v.spec_deleted=FALSE
WHERE COALESCE(p.total_stock,0)<>0 OR COALESCE(v.stock,0)<>0;

-- Keep all existing catalog values intact. Older rows start with no physical
-- balance. Their first stock movement replaces the old amount and opens that row.
-- New rows already use inventory-managed quantities (zero on publication).
ALTER TABLE finished_product_variants ADD COLUMN inventory_opened BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE finished_product_variants ALTER COLUMN inventory_opened SET DEFAULT TRUE;
ALTER TABLE accessory_product_variants ADD COLUMN inventory_opened BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accessory_product_variants ALTER COLUMN inventory_opened SET DEFAULT TRUE;
ALTER TABLE finished_products ADD COLUMN inventory_opened BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE finished_products ALTER COLUMN inventory_opened SET DEFAULT TRUE;
ALTER TABLE accessory_products ADD COLUMN inventory_opened BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE accessory_products ALTER COLUMN inventory_opened SET DEFAULT TRUE;

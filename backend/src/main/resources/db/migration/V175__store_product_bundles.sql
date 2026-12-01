CREATE TABLE store_bundles (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  store_id BIGINT NOT NULL,
  tenant_id BIGINT NOT NULL,
  shelf VARCHAR(12) NOT NULL DEFAULT 'warehouse',
  member_signature CHAR(64) CHARACTER SET ascii NOT NULL,
  active_signature CHAR(64) GENERATED ALWAYS AS (IF(shelf='recycle',NULL,member_signature)) STORED,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  CONSTRAINT chk_bundle_shelf CHECK (shelf IN ('warehouse','selling','recycle')),
  UNIQUE KEY uq_store_bundle_members (store_id,active_signature),
  KEY ix_store_bundle_tab (tenant_id,store_id,shelf,created_at,id),
  FOREIGN KEY (store_id) REFERENCES stores(id)
);

CREATE TABLE store_bundle_members (
  bundle_id BIGINT NOT NULL,
  member_type VARCHAR(12) NOT NULL,
  record_id BIGINT NOT NULL,
  product_id BIGINT NOT NULL,
  product_name VARCHAR(255) NOT NULL,
  quantity INT NOT NULL,
  position_index INT NOT NULL,
  PRIMARY KEY(bundle_id,member_type,record_id),
  KEY ix_bundle_member_lookup(member_type,record_id,bundle_id),
  FOREIGN KEY(bundle_id) REFERENCES store_bundles(id) ON DELETE CASCADE,
  CHECK(member_type IN ('finished','accessory','service')),
  CHECK(quantity>0 AND (member_type<>'service' OR quantity=1))
);

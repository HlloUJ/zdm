CREATE TABLE slab_id_migration (
  old_id BIGINT NOT NULL PRIMARY KEY,
  new_id BIGINT NOT NULL UNIQUE,
  minute_source VARCHAR(16) NOT NULL,
  applied BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (new_id > 0 AND MOD(new_id DIV 1000, 10) = 6),
  CHECK (minute_source IN ('original', 'migration'))
) ENGINE=InnoDB;

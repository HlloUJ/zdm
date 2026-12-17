-- Existing service lines without a worker status start at not_started when read.
ALTER TABLE store_sales_order_lines
  ADD COLUMN service_status VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD CONSTRAINT chk_sales_order_service_status CHECK (
    service_status IS NULL OR (
      source_type <=> 'service' AND service_status IN ('not_started', 'accepted', 'in_progress', 'completed')
    )
  );

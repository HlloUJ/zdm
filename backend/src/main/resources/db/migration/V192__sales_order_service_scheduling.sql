-- Allow scheduling on service lines only. Existing null statuses still mean not started.
ALTER TABLE store_sales_order_lines
  DROP CHECK chk_sales_order_service_status,
  ADD CONSTRAINT chk_sales_order_service_stage CHECK (
    service_status IS NULL OR (
      source_type <=> 'service' AND service_status IN ('not_started', 'scheduling', 'accepted', 'in_progress', 'completed')
    )
  );

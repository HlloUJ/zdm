-- A mixed receipt keeps the supplier balance in balance_id and the purchased
-- balance here. The remaining quantity is site_after - site_before - receipt_purchased_quantity.
-- Keep legacy rows intact. Their submission boundaries cannot be inferred from timestamps.
ALTER TABLE supply_inventory_changes
  ADD COLUMN receipt_purchased_balance_id BIGINT,
  ADD COLUMN receipt_purchased_quantity INT,
  ADD CONSTRAINT fk_receipt_purchased_balance FOREIGN KEY (receipt_purchased_balance_id)
    REFERENCES supply_inventory_balances(id),
  ADD CONSTRAINT chk_mixed_receipt CHECK (
    (receipt_purchased_quantity IS NULL AND receipt_purchased_balance_id IS NULL) OR
    (action = '入库' AND receipt_purchased_balance_id IS NOT NULL AND receipt_purchased_quantity IS NOT NULL
      AND receipt_purchased_quantity > 0 AND receipt_purchased_quantity < site_after - site_before)
  ),
  -- Each input note remains limited to 200 characters. Preserve two distinct legacy client notes.
  MODIFY COLUMN note VARCHAR(401) NOT NULL;

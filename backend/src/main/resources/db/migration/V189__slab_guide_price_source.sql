-- Legacy slabs have no reliable provenance. Preserve every saved price and coefficient.
ALTER TABLE slab_inventory
    ADD COLUMN guide_price_source VARCHAR(16) NOT NULL DEFAULT 'manual',
    ADD CONSTRAINT chk_slab_guide_price_source CHECK (guide_price_source IN ('auto', 'manual'));

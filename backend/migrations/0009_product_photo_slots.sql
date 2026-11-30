-- Up to four photos per product (Phase 9): slots 0–3. The lowest filled slot is the main photo
-- (shop grid, cart, link previews). An existing photo becomes slot 0.
ALTER TABLE product_photos DROP CONSTRAINT product_photos_pkey;
ALTER TABLE product_photos ADD COLUMN slot SMALLINT NOT NULL DEFAULT 0 CHECK (slot BETWEEN 0 AND 3);
ALTER TABLE product_photos ADD PRIMARY KEY (product_id, slot);

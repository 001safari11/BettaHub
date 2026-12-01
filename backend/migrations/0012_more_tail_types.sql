-- Delta and spade tails, so those lots stop showing as halfmoon or plakat.
ALTER TABLE products DROP CONSTRAINT products_fish_tail_check;
ALTER TABLE products ADD CONSTRAINT products_fish_tail_check
  CHECK (fish_tail IN ('halfmoon', 'plakat', 'crowntail', 'veiltail', 'doubletail', 'delta', 'spadetail'));

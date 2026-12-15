-- When the "how are your bettas?" review reminder went out (owner's choice, 2026-12-15), so each delivered
-- order gets it once, even with two servers or after a restart.
ALTER TABLE orders ADD COLUMN review_reminded_at TIMESTAMPTZ;

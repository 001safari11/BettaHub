-- Promo codes, editable by admins (Phase 7). Orders keep their own copy of the code and
-- discount, so editing or switching off a code never changes past orders.
CREATE TABLE promo_codes (
  code         TEXT PRIMARY KEY CHECK (code ~ '^[A-Z0-9]{3,20}$'),
  type         TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
  value        INT NOT NULL CHECK (value > 0 AND (type = 'fixed' OR value <= 100)),
  min_subtotal INT NOT NULL DEFAULT 0 CHECK (min_subtotal >= 0),
  description  TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 120),
  active       BOOLEAN NOT NULL DEFAULT true,
  position     BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE, -- display order
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Couriers and their fees, editable by admins (Phase 5). Orders keep their own copy of the
-- fee they paid, so changing a fee here never changes past orders.
CREATE TABLE shipping_methods (
  id                    TEXT PRIMARY KEY,
  provider              TEXT NOT NULL,
  name                  TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  fee                   NUMERIC(12, 2) NOT NULL CHECK (fee >= 0),
  eta_text              TEXT NOT NULL,
  coverage              TEXT NOT NULL DEFAULT '',
  -- A courier tracking page with {tracking} where the tracking number goes; NULL when there is none.
  tracking_url_template TEXT CHECK (tracking_url_template LIKE 'https://%{tracking}%'),
  active                BOOLEAN NOT NULL DEFAULT true,
  position              BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE, -- display order
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

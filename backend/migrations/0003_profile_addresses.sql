-- Customer profile and saved delivery addresses (Phase 3).

ALTER TABLE users ADD COLUMN phone TEXT CHECK (phone ~ '^(\+63|0)9\d{9}$');

CREATE TABLE addresses (
  id          TEXT PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  label       TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 30),
  full_name   TEXT NOT NULL,
  phone       TEXT NOT NULL,
  line1       TEXT NOT NULL,
  city        TEXT NOT NULL,
  province    TEXT NOT NULL,
  postal_code TEXT NOT NULL CHECK (postal_code ~ '^\d{4}$'),
  is_default  BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL
);
CREATE INDEX addresses_user_idx ON addresses (user_id, created_at);
-- At most one default address per customer.
CREATE UNIQUE INDEX addresses_one_default ON addresses (user_id) WHERE is_default;

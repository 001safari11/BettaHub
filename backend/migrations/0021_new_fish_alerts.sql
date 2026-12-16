-- "Notify me" (owner's choice, 2026-12-15): emails waiting for the next new fish. Each is emailed once, then deleted.
CREATE TABLE new_fish_alerts (
  email      TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

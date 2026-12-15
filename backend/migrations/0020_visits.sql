-- Who is on the site (owner's choice, 2026-12-15): one row per browser per day, and when each customer was last seen.
-- No IP address, location or device is stored; a browser is a random id it keeps in its own storage.
ALTER TABLE users ADD COLUMN last_seen_at TIMESTAMPTZ;

CREATE TABLE site_visits (
  day        DATE NOT NULL,
  visitor_id TEXT NOT NULL,
  user_id    UUID REFERENCES users (id) ON DELETE SET NULL,
  views      INT NOT NULL DEFAULT 1,
  last_path  TEXT NOT NULL,
  last_at    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (day, visitor_id)
);

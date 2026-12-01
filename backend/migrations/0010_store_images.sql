-- Shop-wide images, kept apart from store_settings so the store info every page loads stays small.
-- qrph: the shop's QR Ph code, which buyers scan with GCash, Maya or any bank app.
CREATE TABLE store_images (
  key          TEXT PRIMARY KEY CHECK (key IN ('qrph')),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data         BYTEA NOT NULL CHECK (octet_length(data) <= 1048576),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

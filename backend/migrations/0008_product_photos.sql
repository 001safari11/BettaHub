-- One photo per product (Phase 8). Kept in the database so it survives redeploys on hosts
-- whose disk is wiped (Render's free plan). The browser shrinks photos before upload.
CREATE TABLE product_photos (
  product_id   TEXT PRIMARY KEY REFERENCES products (id),
  content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
  data         BYTEA NOT NULL CHECK (octet_length(data) <= 1048576),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

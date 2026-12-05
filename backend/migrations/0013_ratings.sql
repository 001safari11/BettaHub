-- Star ratings beyond the per-fish reviews: a buyer rates the shop once per delivered order ('shop'),
-- and any visitor rates the website itself ('site'). Admins can hide one; good shop ratings may show on the home page.
CREATE TABLE ratings (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('shop', 'site')),
  user_id     UUID REFERENCES users (id),
  order_id    TEXT UNIQUE REFERENCES orders (id), -- one shop rating per order
  author_name TEXT NOT NULL DEFAULT '',
  rating      INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'hidden')),
  created_at  TIMESTAMPTZ NOT NULL,
  CHECK ((kind = 'shop') = (order_id IS NOT NULL))
);
CREATE INDEX ratings_kind_created_idx ON ratings (kind, created_at);

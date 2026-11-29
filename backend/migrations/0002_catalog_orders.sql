-- Catalog, orders and payments (Phase 2).
-- Ids stay text ('prd-…', 'ord-…') so rows that still live in the mock files
-- (refunds, appointments, reviews) keep pointing at the right records.

CREATE TABLE categories (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  kind        TEXT NOT NULL CHECK (kind IN ('fish', 'supply')),
  description TEXT NOT NULL DEFAULT '',
  position    BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE -- display order: the order they were added
);
CREATE UNIQUE INDEX categories_name_ci ON categories (lower(name));

CREATE TABLE products (
  id              TEXT PRIMARY KEY,
  lot             INT NOT NULL UNIQUE CHECK (lot > 0),
  slug            TEXT NOT NULL UNIQUE,
  sku             TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL,
  category_id     TEXT NOT NULL REFERENCES categories (id),
  type            TEXT NOT NULL CHECK (type IN ('fish', 'supply')),
  price           NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
  stock           INT NOT NULL CHECK (stock >= 0),
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  featured        BOOLEAN NOT NULL DEFAULT false,
  best_seller     BOOLEAN NOT NULL DEFAULT false,
  sold_count      INT NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  description     TEXT NOT NULL DEFAULT '',
  -- Each fish is its own lot; these describe it. All NULL for supplies.
  fish_tail       TEXT CHECK (fish_tail IN ('halfmoon', 'plakat', 'crowntail', 'veiltail', 'doubletail')),
  fish_color      TEXT,
  fish_sex        TEXT CHECK (fish_sex IN ('male', 'female', 'pair')),
  fish_age_months INT CHECK (fish_age_months >= 0),
  fish_size_cm    NUMERIC(4, 1) CHECK (fish_size_cm >= 0), -- the admin form allows 0 (not measured yet)
  -- Display hints only (drawing colors, supply icon/unit); nothing queries inside them.
  supply          JSONB,
  art             JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((type = 'fish') = (fish_tail IS NOT NULL AND fish_color IS NOT NULL AND fish_sex IS NOT NULL
                            AND fish_age_months IS NOT NULL AND fish_size_cm IS NOT NULL)),
  CHECK (type = 'fish' OR (fish_tail IS NULL AND fish_color IS NULL AND fish_sex IS NULL
                           AND fish_age_months IS NULL AND fish_size_cm IS NULL))
);
CREATE INDEX products_category_idx ON products (category_id);
CREATE TRIGGER products_set_updated_at BEFORE UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE stock_movements (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products (id),
  change     INT NOT NULL CHECK (change <> 0),
  reason     TEXT NOT NULL,
  by_user    UUID REFERENCES users (id),
  at         TIMESTAMPTZ NOT NULL
);
CREATE INDEX stock_movements_product_at_idx ON stock_movements (product_id, at);

-- Totals and the shipping address are snapshots of the order as placed (skills.md §7):
-- they must not change when products, promos or a customer's details change later.
CREATE TABLE orders (
  id                 TEXT PRIMARY KEY,
  number             TEXT NOT NULL UNIQUE,
  user_id            UUID NOT NULL REFERENCES users (id),
  client_request_id  UUID,
  status             TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled')),
  payment_status     TEXT NOT NULL CHECK (payment_status IN ('unpaid', 'paid', 'refund_due', 'refunded', 'partially_refunded')),
  payment_reference  TEXT,
  shipping_method_id TEXT NOT NULL, -- no FK: shipping methods are still mock data (Phase 4)
  tracking_number    TEXT,
  ship_full_name     TEXT NOT NULL,
  ship_phone         TEXT NOT NULL,
  ship_line1         TEXT NOT NULL,
  ship_city          TEXT NOT NULL,
  ship_province      TEXT NOT NULL,
  ship_postal_code   TEXT NOT NULL,
  subtotal           NUMERIC(12, 2) NOT NULL CHECK (subtotal >= 0),
  discount           NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  shipping_fee       NUMERIC(12, 2) NOT NULL CHECK (shipping_fee >= 0),
  total              NUMERIC(12, 2) NOT NULL CHECK (total >= 0),
  promo_code         TEXT,
  created_at         TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, client_request_id),
  CHECK (total = subtotal - discount + shipping_fee)
);
CREATE INDEX orders_user_created_idx ON orders (user_id, created_at);

-- Name, SKU and unit price as purchased (historical snapshot, not denormalization).
CREATE TABLE order_items (
  order_id   TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  line_no    INT NOT NULL CHECK (line_no > 0),
  product_id TEXT NOT NULL REFERENCES products (id),
  name       TEXT NOT NULL,
  sku        TEXT NOT NULL,
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  quantity   INT NOT NULL CHECK (quantity BETWEEN 1 AND 99),
  PRIMARY KEY (order_id, line_no)
);

CREATE TABLE order_status_history (
  id       BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  status   TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled')),
  at       TIMESTAMPTZ NOT NULL,
  by_user  UUID REFERENCES users (id),
  note     TEXT,
  reason   TEXT
);
CREATE INDEX order_status_history_order_idx ON order_status_history (order_id, id);

CREATE TABLE payments (
  id                  TEXT PRIMARY KEY,
  order_id            TEXT NOT NULL REFERENCES orders (id),
  user_id             UUID NOT NULL REFERENCES users (id),
  provider            TEXT NOT NULL,
  provider_session_id TEXT NOT NULL UNIQUE,
  amount              NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  currency            TEXT NOT NULL DEFAULT 'PHP',
  status              TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'expired', 'needs_review')),
  checkout_url        TEXT,
  expires_at          TIMESTAMPTZ,
  paid_at             TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL,
  updated_at          TIMESTAMPTZ NOT NULL
);
CREATE INDEX payments_order_idx ON payments (order_id);

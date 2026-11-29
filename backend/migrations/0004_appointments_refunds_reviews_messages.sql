-- Appointments, refund requests, reviews and contact messages (Phase 4).

-- The shop's booking rules: one configuration document edited as a whole by an admin
-- (opening hours per weekday, closed dates, per-type duration and capacity). Nothing
-- queries inside it, so it is kept as JSONB in a single row on purpose.
CREATE TABLE appointment_settings (
  id         INT PRIMARY KEY CHECK (id = 1),
  settings   JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE appointments (
  id                TEXT PRIMARY KEY,
  number            TEXT NOT NULL UNIQUE,
  user_id           UUID NOT NULL REFERENCES users (id),
  client_request_id UUID,
  type              TEXT NOT NULL CHECK (type IN ('pickup', 'consultation')),
  starts_at         TIMESTAMPTZ NOT NULL,
  ends_at           TIMESTAMPTZ NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  order_id          TEXT REFERENCES orders (id),
  notes             TEXT,
  admin_note        TEXT,
  created_at        TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, client_request_id),
  CHECK (ends_at > starts_at)
);
CREATE INDEX appointments_slot_idx ON appointments (type, starts_at);
CREATE INDEX appointments_user_idx ON appointments (user_id, starts_at);

CREATE TABLE appointment_history (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments (id) ON DELETE CASCADE,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')),
  at             TIMESTAMPTZ NOT NULL,
  by_user        UUID REFERENCES users (id),
  note           TEXT
);
CREATE INDEX appointment_history_idx ON appointment_history (appointment_id, id);

CREATE TABLE refund_requests (
  id               TEXT PRIMARY KEY,
  number           TEXT NOT NULL UNIQUE,
  order_id         TEXT NOT NULL REFERENCES orders (id),
  user_id          UUID NOT NULL REFERENCES users (id),
  reason           TEXT NOT NULL CHECK (reason IN ('dead_on_arrival', 'damaged', 'wrong_item', 'not_as_described', 'order_cancelled', 'other')),
  details          TEXT NOT NULL,
  requested_amount NUMERIC(12, 2) NOT NULL CHECK (requested_amount >= 0),
  approved_amount  NUMERIC(12, 2) CHECK (approved_amount >= 0),
  status           TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'refunded')),
  admin_note       TEXT,
  reference        TEXT,
  created_at       TIMESTAMPTZ NOT NULL
);
-- One open request per order, even if two servers take requests at once.
CREATE UNIQUE INDEX refund_requests_one_open ON refund_requests (order_id) WHERE status IN ('pending', 'approved');

-- Items as claimed, with the unit price paid (snapshot from the order).
CREATE TABLE refund_request_items (
  refund_id  TEXT NOT NULL REFERENCES refund_requests (id) ON DELETE CASCADE,
  line_no    INT NOT NULL CHECK (line_no > 0),
  product_id TEXT NOT NULL REFERENCES products (id),
  name       TEXT NOT NULL,
  quantity   INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (refund_id, line_no)
);

CREATE TABLE refund_history (
  id        BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  refund_id TEXT NOT NULL REFERENCES refund_requests (id) ON DELETE CASCADE,
  status    TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'refunded')),
  at        TIMESTAMPTZ NOT NULL,
  by_user   UUID REFERENCES users (id),
  note      TEXT
);
CREATE INDEX refund_history_idx ON refund_history (refund_id, id);

CREATE TABLE reviews (
  id              TEXT PRIMARY KEY,
  product_id      TEXT NOT NULL REFERENCES products (id),
  user_id         UUID REFERENCES users (id), -- NULL only for seeded sample reviews
  author_name     TEXT NOT NULL,
  rating          INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body            TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('approved', 'hidden')),
  sample          BOOLEAN NOT NULL DEFAULT false,
  moderation_note TEXT,
  created_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (product_id, user_id) -- one review per product per customer
);

CREATE TABLE contact_messages (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  subject    TEXT NOT NULL DEFAULT '',
  message    TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
  handled_at TIMESTAMPTZ,
  handled_by UUID REFERENCES users (id),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX contact_messages_created_idx ON contact_messages (created_at);

-- Store details and FAQ, editable by admins (Phase 6).

-- The shop's public details (name, contact, hours, social links): one document edited as a
-- whole on the admin Store page and read whole by the site. Kept as JSONB in a single row.
CREATE TABLE store_settings (
  id         INT PRIMARY KEY CHECK (id = 1),
  info       JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE faqs (
  id       TEXT PRIMARY KEY,
  topic    TEXT NOT NULL DEFAULT '' CHECK (length(topic) <= 40),
  question TEXT NOT NULL CHECK (length(question) BETWEEN 5 AND 200),
  answer   TEXT NOT NULL CHECK (length(answer) BETWEEN 5 AND 2000),
  sample   BOOLEAN NOT NULL DEFAULT false, -- the starter answers, until an admin edits them
  position BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE -- display order
);

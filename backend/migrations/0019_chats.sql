-- Customer <-> shop conversations (owner's choice, 2026-12-15). Text and files are sealed (AES-256-GCM) by the
-- server before they are written, so these columns hold ciphertext only.
CREATE TABLE chat_files (
  id           TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data         BYTEA NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE chat_messages (
  id         TEXT PRIMARY KEY,
  user_id    UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sender     TEXT NOT NULL CHECK (sender IN ('customer', 'shop')),
  body       TEXT,
  file_id    TEXT REFERENCES chat_files (id) ON DELETE SET NULL,
  file_type  TEXT,
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX chat_messages_user_idx ON chat_messages (user_id, created_at);

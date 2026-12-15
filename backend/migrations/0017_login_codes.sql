-- Log in with a 6-digit code sent to the email (owner's decision, 2026-12-15). Keyed by email, not user,
-- because a new buyer has no account until the code proves the address is theirs. Only an HMAC is stored.
CREATE TABLE login_codes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  attempts   INT NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX login_codes_email_created_idx ON login_codes (email, created_at);

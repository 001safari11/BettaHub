-- Every account needs a real email (owner's decision, 2026-12-11). A short-lived build let Facebook accounts
-- without one in under an fb-<id>@no-email.invalid stand-in; remove those that never ordered or booked
-- (their sessions and addresses go with them), then refuse such addresses for good.
DELETE FROM users u
WHERE u.email LIKE '%.invalid' AND u.role = 'customer'
  AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM payments WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM appointments WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM refund_requests WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM reviews WHERE user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM ratings WHERE user_id = u.id);

ALTER TABLE users ADD CONSTRAINT users_email_real CHECK (email NOT LIKE '%.invalid');

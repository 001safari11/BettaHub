import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

const TTL_MS = 10 * 60_000;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_WINDOW = 3;
const MAX_ATTEMPTS = 5;

const hashCode = (secret, email, code) => createHmac('sha256', secret).update(`login:${email}:${code}`).digest('hex');

/** A new 6-digit login code for the email, or null once it has had 3 codes in the last 15 minutes. */
export async function createLoginCode(db, secret, email, now = new Date()) {
  return db.transaction(async (tx) => {
    // One request per email at a time, so parallel requests cannot both pass the count.
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`login:${email}`]);
    const { rows: [{ n }] } = await tx.query(
      'SELECT count(*)::int AS n FROM login_codes WHERE email = $1 AND created_at > $2',
      [email, new Date(now.getTime() - WINDOW_MS)],
    );
    if (n >= MAX_PER_WINDOW) return null;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await tx.query(
      'INSERT INTO login_codes (email, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4)',
      [email, hashCode(secret, email, code), new Date(now.getTime() + TTL_MS), now],
    );
    return code;
  });
}

/**
 * True when the code matches the email's latest open code; it and any older open codes are then used up.
 * A wrong code counts an attempt, and 5 attempts lock the code.
 */
export async function useLoginCode(db, secret, email, code, now = new Date()) {
  return db.transaction(async (tx) => {
    const { rows: [otp] } = await tx.query(
      `SELECT id, code_hash, expires_at, attempts FROM login_codes
       WHERE email = $1 AND used_at IS NULL ORDER BY created_at DESC, id LIMIT 1 FOR UPDATE`,
      [email],
    );
    if (!otp || otp.attempts >= MAX_ATTEMPTS || new Date(otp.expires_at) <= now) return false;
    if (!timingSafeEqual(Buffer.from(hashCode(secret, email, code), 'hex'), Buffer.from(otp.code_hash, 'hex'))) {
      await tx.query('UPDATE login_codes SET attempts = attempts + 1 WHERE id = $1', [otp.id]); // committed: the miss counts
      return false;
    }
    await tx.query('UPDATE login_codes SET used_at = $2 WHERE email = $1 AND used_at IS NULL', [email, now]);
    return true;
  });
}

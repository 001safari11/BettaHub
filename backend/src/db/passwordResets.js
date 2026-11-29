import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AppError } from '../errors.js';

const TTL_MS = 10 * 60_000;
const WINDOW_MS = 15 * 60_000;
const MAX_PER_WINDOW = 3;
const MAX_ATTEMPTS = 5;

const hashCode = (secret, userId, code) => createHmac('sha256', secret).update(`${userId}:${code}`).digest('hex');

export const invalidCode = () => new AppError(400, 'INVALID_CODE', 'That code is invalid or has expired. Request a new one.', { code: 'Invalid or expired code.' });

/**
 * Creates a 6-digit code for the user, or returns null once the user has had
 * MAX_PER_WINDOW codes in the last 15 minutes. Only an HMAC of the code is stored.
 */
export async function createResetCode(db, secret, userId, now = new Date()) {
  return db.transaction(async (tx) => {
    // Lock the user row so parallel requests cannot both pass the per-window count.
    await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
    const { rows: [{ n }] } = await tx.query(
      'SELECT count(*)::int AS n FROM password_reset_otps WHERE user_id = $1 AND created_at > $2',
      [userId, new Date(now.getTime() - WINDOW_MS)],
    );
    if (n >= MAX_PER_WINDOW) return null;
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await tx.query(
      'INSERT INTO password_reset_otps (user_id, code_hash, expires_at, created_at) VALUES ($1, $2, $3, $4)',
      [userId, hashCode(secret, userId, code), new Date(now.getTime() + TTL_MS), now],
    );
    return code;
  });
}

/**
 * Checks the user's latest unused code and, if it matches, sets the new password hash and
 * retires every open code. A wrong code counts an attempt; 5 attempts lock the code.
 * Throws INVALID_CODE for wrong, expired, used or locked codes.
 */
export async function resetPassword(db, secret, { userId, code, passwordHash }, now = new Date()) {
  const ok = await db.transaction(async (tx) => {
    const { rows: [otp] } = await tx.query(
      `SELECT id, code_hash, expires_at, attempts FROM password_reset_otps
       WHERE user_id = $1 AND used_at IS NULL ORDER BY created_at DESC, id LIMIT 1 FOR UPDATE`,
      [userId],
    );
    if (!otp || otp.attempts >= MAX_ATTEMPTS || new Date(otp.expires_at) <= now) return false;
    const given = Buffer.from(hashCode(secret, userId, code), 'hex');
    if (!timingSafeEqual(given, Buffer.from(otp.code_hash, 'hex'))) {
      // Committed, not rolled back: the failed attempt must count.
      await tx.query('UPDATE password_reset_otps SET attempts = attempts + 1 WHERE id = $1', [otp.id]);
      return false;
    }
    await tx.query('UPDATE password_reset_otps SET used_at = $2 WHERE user_id = $1 AND used_at IS NULL', [userId, now]);
    await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
    // Log out everywhere: whoever knew the old password must not keep a session.
    await tx.query('UPDATE sessions SET revoked_at = $2 WHERE user_id = $1 AND revoked_at IS NULL', [userId, now]);
    return true;
  });
  if (!ok) throw invalidCode();
}

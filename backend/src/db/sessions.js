import { createHash, randomBytes } from 'node:crypto';

export const SESSION_TTL_MS = 7 * 24 * 3600_000;

export const hashToken = (token) => createHash('sha256').update(token).digest('hex');

async function insertSession(q, userId, now) {
  const token = randomBytes(32).toString('base64url');
  await q.query(
    'INSERT INTO sessions (user_id, token_hash, expires_at, created_at) VALUES ($1, $2, $3, $4)',
    [userId, hashToken(token), new Date(now.getTime() + SESSION_TTL_MS), now],
  );
  return token;
}

/** Starts a session and returns its refresh token. Only the token's SHA-256 is stored. */
export const createSession = (db, userId, now = new Date()) => insertSession(db, userId, now);

/**
 * Swaps a live refresh token for a new one (the old session is revoked).
 * Returns { userId, token } or null when the token is unknown, revoked or expired.
 */
export function rotateSession(db, token, now = new Date()) {
  return db.transaction(async (tx) => {
    const { rows: [s] } = await tx.query(
      `SELECT id, user_id FROM sessions
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2 FOR UPDATE`,
      [hashToken(token), now],
    );
    if (!s) return null;
    await tx.query('UPDATE sessions SET revoked_at = $2 WHERE id = $1', [s.id, now]);
    return { userId: s.user_id, token: await insertSession(tx, s.user_id, now) };
  });
}

export async function revokeSession(db, token, now = new Date()) {
  await db.query('UPDATE sessions SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL', [hashToken(token), now]);
}

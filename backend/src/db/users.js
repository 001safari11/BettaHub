import { AppError } from '../errors.js';

const COLUMNS = `id, username, email, full_name AS "fullName", phone, role, password_hash AS "passwordHash", created_at AS "createdAt", last_seen_at AS "lastSeenAt"`;
const toUser = (row) => ({ ...row, createdAt: new Date(row.createdAt).toISOString(), lastSeenAt: row.lastSeenAt ? new Date(row.lastSeenAt).toISOString() : null });

/**
 * Postgres owns accounts; routes still read `store.users`, so it is filled from the
 * database at startup and kept in step by `insertUser`.
 * shortcut: the cache is per process, so a second server instance would miss the
 * other's signups (the unique constraints still stop duplicates). Drop the cache when
 * the routes query users directly.
 */
export async function loadUsers(db, store, { seedDemo = false } = {}) {
  const demo = store.users;
  let { rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE is_active ORDER BY created_at`);
  if (rows.length === 0 && seedDemo) {
    for (const u of demo) {
      await db.query(
        `INSERT INTO users (id, username, email, full_name, role, password_hash, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT DO NOTHING`,
        [u.id, u.username, u.email, u.fullName, u.role, u.passwordHash, u.createdAt],
      );
    }
    ({ rows } = await db.query(`SELECT ${COLUMNS} FROM users WHERE is_active ORDER BY created_at`));
  }
  store.users = rows.map(toUser);
}

/**
 * Inserts a user (a customer unless role says otherwise) and returns it in the store's shape.
 * Unique violations become the same 409s as the cache check. Only trusted code passes a role:
 * the signup route never does.
 */
export async function insertUser(db, { username, email, fullName, passwordHash, role = 'customer' }) {
  try {
    const { rows: [row] } = await db.query(
      `INSERT INTO users (username, email, full_name, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
      [username, email, fullName, passwordHash, role],
    );
    return toUser(row);
  } catch (err) {
    if (err.code !== '23505') throw err;
    if (String(err.constraint ?? err.detail ?? err.message).includes('email')) throw emailTaken();
    throw usernameTaken();
  }
}

/** Saves a user's name and phone. */
export const updateProfile = (db, { id, fullName, phone }) =>
  db.query('UPDATE users SET full_name = $2, phone = $3 WHERE id = $1', [id, fullName, phone ?? null]);

/** Saves a new password hash and ends every session except the one with `keepTokenHash` (the one making the change). */
export async function changePassword(db, { id, passwordHash, keepTokenHash }) {
  await db.transaction(async (tx) => {
    await tx.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
    await tx.query(
      'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND token_hash IS DISTINCT FROM $2',
      [id, keepTokenHash ?? null],
    );
  });
}

export const emailTaken = () => new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists.', { email: 'Already registered. Try logging in.' });
export const usernameTaken = () => new AppError(409, 'USERNAME_TAKEN', 'That username is taken.', { username: 'Already taken.' });

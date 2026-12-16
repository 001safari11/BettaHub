import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb, MIGRATIONS_DIR } from './helpers.js';
import { runMigrations } from '../src/db/migrate.js';

const insertUser = (db, fields = {}) => {
  const u = { email: 'ana@mail.com', username: 'ana', role: 'customer', ...fields };
  return db.query(
    `INSERT INTO users (email, username, password_hash, role, full_name)
     VALUES ($1, $2, 'hash', $3, 'Ana') RETURNING *`,
    [u.email, u.username, u.role],
  );
};

describe('migrations', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('applies each file once', async () => {
    const fresh = await createTestDb({ migrate: false });
    expect(await runMigrations(fresh, MIGRATIONS_DIR)).toEqual(['0001_auth.sql', '0002_catalog_orders.sql', '0003_profile_addresses.sql', '0004_appointments_refunds_reviews_messages.sql', '0005_shipping_methods.sql', '0006_store_content.sql', '0007_promo_codes.sql', '0008_product_photos.sql', '0009_product_photo_slots.sql', '0010_store_images.sql', '0011_store_qr_codes.sql', '0012_more_tail_types.sql', '0013_ratings.sql', '0014_promo_show_on_home.sql', '0015_gif_fish_photos.sql', '0016_every_account_has_email.sql', '0017_login_codes.sql', '0018_review_reminders.sql', '0019_chats.sql', '0020_visits.sql', '0021_new_fish_alerts.sql']);
    expect(await runMigrations(fresh, MIGRATIONS_DIR)).toEqual([]);
  });

  it('rejects a duplicate email', async () => {
    await insertUser(db);
    await expect(insertUser(db, { username: 'ana2' })).rejects.toMatchObject({ code: '23505' });
  });

  it('rejects an unknown role and an uppercase email', async () => {
    await expect(insertUser(db, { role: 'owner' })).rejects.toMatchObject({ code: '23514' });
    await expect(insertUser(db, { email: 'A@b.com' })).rejects.toMatchObject({ code: '23514' });
  });

  it('bumps updated_at on update', async () => {
    const { rows: [before] } = await insertUser(db);
    // now() is fixed within a transaction, so the update runs in its own statement later.
    await new Promise((r) => setTimeout(r, 5));
    const { rows: [after] } = await db.query(`UPDATE users SET full_name = 'Ana B' WHERE id = $1 RETURNING *`, [before.id]);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });

  it('rolls back a failed transaction', async () => {
    await expect(db.transaction(async (tx) => {
      await insertUser(tx);
      throw new Error('boom');
    })).rejects.toThrow('boom');
    expect((await db.query('SELECT count(*)::int AS n FROM users')).rows[0].n).toBe(0);
  });
});

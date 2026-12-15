import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, makeApp, asAdmin, asCustomer } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

describe('admin backup download', () => {
  it('gives the admin every table as one uncached file, without login sessions or reset codes', async () => {
    const ctx = await makePgApp(await createTestDb());
    const admin = await asAdmin(ctx.app); // logging in writes a session row, which must stay out
    const res = await request(ctx.app).get('/api/admin/backup').set(auth(admin));

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="bettahub-backup-\d{4}-\d{2}-\d{2}\.json"$/);
    const { createdAt, tables } = JSON.parse(res.text);
    expect(Date.parse(createdAt)).not.toBeNaN();
    expect(tables.users.length).toBeGreaterThan(0);
    expect(tables.products.length).toBeGreaterThan(0);
    expect(tables).not.toHaveProperty('sessions');
    expect(tables).not.toHaveProperty('password_reset_otps');
  });

  it('refuses anyone who is not an admin', async () => {
    const ctx = await makePgApp(await createTestDb());
    expect((await request(ctx.app).get('/api/admin/backup')).status).toBe(401);
    expect((await request(ctx.app).get('/api/admin/backup').set(auth(await asCustomer(ctx.app)))).status).toBe(403);
  });

  it('says so when there is no database', async () => {
    const { app } = await makeApp();
    expect((await request(app).get('/api/admin/backup').set(auth(await asAdmin(app)))).status).toBe(503);
  });
});

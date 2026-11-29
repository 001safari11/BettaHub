import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp } from './helpers.js';

const cookieOf = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('bh_refresh='))?.split(';')[0];

describe('login sessions (Postgres)', () => {
  let db, app;
  beforeEach(async () => {
    db = await createTestDb();
    ({ app } = await makePgApp(db));
  });
  afterEach(() => vi.useRealTimers());

  const login = () => request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'Customer123!' });
  const refresh = (cookie) => request(app).post('/api/auth/refresh').set('Cookie', cookie ?? '');

  it('sets an httpOnly refresh cookie scoped to /api/auth and stores only its hash', async () => {
    const res = await login();
    const raw = res.headers['set-cookie'].find((c) => c.startsWith('bh_refresh='));
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/api\/auth/);
    expect(raw).toMatch(/SameSite=Lax/i);
    const value = cookieOf(res).split('=')[1];
    const { rows } = await db.query('SELECT token_hash FROM sessions');
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).not.toBe(value);
  });

  it('signup also starts a session', async () => {
    const res = await request(app).post('/api/auth/signup').send({ fullName: 'Ana', username: 'ana_r', email: 'ana@mail.com', password: 'longenough1' });
    expect(cookieOf(res)).toBeDefined();
  });

  it('refresh gives a new access token and rotates the cookie; the old cookie stops working', async () => {
    const first = cookieOf(await login());
    const res = await refresh(first);
    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user.username).toBe('demo_customer');
    const second = cookieOf(res);
    expect(second).toBeDefined();
    expect(second).not.toBe(first);

    expect((await refresh(first)).status).toBe(401);
    expect((await refresh(second)).status).toBe(200);
  });

  it('finds the refresh cookie among other cookies, as browsers send them', async () => {
    const cookie = cookieOf(await login());
    expect((await refresh(`theme=dark; ${cookie}; other=1`)).status).toBe(200);
  });

  it('refresh without a cookie is 401', async () => {
    expect((await refresh()).status).toBe(401);
  });

  it('logout ends the session and clears the cookie', async () => {
    const cookie = cookieOf(await login());
    const out = await request(app).post('/api/auth/logout').set('Cookie', cookie);
    expect(out.status).toBe(204);
    expect(out.headers['set-cookie'].join()).toMatch(/bh_refresh=;/);
    expect((await refresh(cookie)).status).toBe(401);
  });

  it('a session expires after 7 days', async () => {
    const cookie = cookieOf(await login());
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 7 * 24 * 3600_000 + 60_000);
    expect((await refresh(cookie)).status).toBe(401);
  });

  it('access tokens last 15 minutes', async () => {
    const { body } = await login();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 16 * 60_000);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${body.token}`);
    expect(me.status).toBe(401);
  });

  it('a password reset ends every session of that user', async () => {
    const cookie = cookieOf(await login());
    const { body } = await request(app).post('/api/auth/password/forgot').send({ email: 'customer@bettahub.test' });
    await request(app).post('/api/auth/password/reset').send({ email: 'customer@bettahub.test', code: body.demo.code, newPassword: 'brand-new-pass' });
    expect((await refresh(cookie)).status).toBe(401);
  });
});

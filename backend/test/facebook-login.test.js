import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createTestDb, makeApp, makePgApp } from './helpers.js';

/** A stand-in for Facebook's Graph API: answers the code exchange, the token check, then "who is this?". */
function fakeFacebook(profile, tokenCheck = { is_valid: true, app_id: 'app-1' }) {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    const body = url.includes('/oauth/access_token') ? { access_token: 'fb-token' } : url.includes('/debug_token') ? { data: tokenCheck } : profile;
    return { json: async () => body };
  };
  return { calls, fetchImpl };
}

async function fbApp(profile, tokenCheck) {
  const fake = fakeFacebook(profile, tokenCheck);
  const ctx = await makePgApp(await createTestDb(), { config: { facebook: { appId: 'app-1', appSecret: 'secret-1', fetchImpl: fake.fetchImpl } } });
  return { ...ctx, fake };
}

/** Starts the login like the button does, then comes back from Facebook with a code. */
async function loginWithFacebook(app, { next = '/checkout', state } = {}) {
  const start = await request(app).get(`/api/auth/facebook?next=${encodeURIComponent(next)}`);
  const sent = new URL(start.headers.location);
  const cookie = start.headers['set-cookie'].find((c) => c.startsWith('bh_fb='));
  const back = await request(app).get(`/api/auth/facebook/callback?code=abc&state=${state ?? sent.searchParams.get('state')}`).set('Cookie', cookie.split(';')[0]);
  return { start, sent, back };
}

const refreshCookie = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('bh_refresh='))?.split(';')[0];

describe('Facebook login', () => {
  it('stays hidden until the app keys are set', async () => {
    const { app } = await makePgApp(await createTestDb());
    expect((await request(app).get('/api/auth/providers')).body).toEqual({ facebook: false, google: false });
    expect((await request(app).get('/api/auth/facebook')).status).toBe(404);
    const mock = (await makeApp({ config: { facebook: { appId: 'a', appSecret: 'b' } } })).app;
    expect((await request(mock).get('/api/auth/providers')).body).toEqual({ facebook: false, google: false }); // needs the database
  });

  it('creates a customer from a new Facebook account and lands back where they were', async () => {
    const { app, fake } = await fbApp({ id: '42', name: 'Juan Dela Cruz', email: 'Juan@Example.com' });
    expect((await request(app).get('/api/auth/providers')).body).toEqual({ facebook: true, google: false, facebookAppId: 'app-1' });
    const { sent, back } = await loginWithFacebook(app);
    expect(sent.origin + sent.pathname).toBe('https://www.facebook.com/v21.0/dialog/oauth');
    expect(sent.searchParams.get('scope')).toBe('email,public_profile');
    expect(back.headers.location).toBe('http://localhost:5173/login/facebook?next=%2Fcheckout');
    expect(fake.calls[1]).toContain('appsecret_proof=');
    expect(fake.calls.join(' ')).not.toContain('secret-1&code'); // the secret goes to the token exchange only

    const me = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(back));
    expect(me.body.user).toMatchObject({ email: 'juan@example.com', fullName: 'Juan Dela Cruz', role: 'customer' });
    expect(me.body.user.username).toMatch(/^juan_dela_cruz_\d{4}$/);
  });

  it('logs an existing customer into their own account by email, without a second account', async () => {
    const { app, store } = await fbApp({ id: '7', name: 'Someone', email: 'customer@bettahub.test' });
    const before = store.users.length;
    const { back } = await loginWithFacebook(app);
    const me = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(back));
    expect(me.body.user.username).toBe('demo_customer');
    expect(store.users.length).toBe(before);
  });

  it('refuses forged or broken answers, staff accounts and accounts without email', async () => {
    const forged = await loginWithFacebook((await fbApp({ email: 'x@y.co' })).app, { state: 'not-the-one' });
    expect(forged.back.headers.location).toBe('http://localhost:5173/login?facebook=expired');
    expect(refreshCookie(forged.back)).toBeUndefined();

    const staff = await loginWithFacebook((await fbApp({ name: 'Admin', email: 'admin@bettahub.test' })).app);
    expect(staff.back.headers.location).toMatch(/facebook=staff$/);

    const noId = await loginWithFacebook((await fbApp({ name: 'Nobody' })).app);
    expect(noId.back.headers.location).toMatch(/facebook=no-email$/);
  });

  it('lets a Facebook account with no email (signed up by phone) in, by its Facebook ID, and gets it back next time', async () => {
    const { app, store } = await fbApp({ id: '9', name: 'Phone Only' });
    const first = await loginWithFacebook(app);
    expect(first.back.headers.location).toBe('http://localhost:5173/login/facebook?next=%2Fcheckout');
    const me = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(first.back));
    expect(me.body.user).toMatchObject({ fullName: 'Phone Only', email: null, role: 'customer' });
    const before = store.users.length;
    const again = await loginWithFacebook(app);
    const me2 = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(again.back));
    expect(me2.body.user.id).toBe(me.body.user.id);
    expect(store.users.length).toBe(before);
  });

  it('does not let anyone sign up with the stand-in address of a Facebook account', async () => {
    const { app } = await fbApp({ id: '9', name: 'Phone Only' });
    const res = await request(app).post('/api/auth/signup').send({ fullName: 'Taker', username: 'taker_1', email: 'fb-9@no-email.invalid', password: 'longpassword1' });
    expect(res.status).toBe(400);
  });

  it('never sends the buyer to another site or the admin area afterwards', async () => {
    for (const next of ['https://evil.example', '//evil.example', '/admin/store']) {
      const { back } = await loginWithFacebook((await fbApp({ name: 'A', email: 'a@b.co' })).app, { next });
      expect(back.headers.location).toBe('http://localhost:5173/login/facebook?next=%2F');
    }
  });

  describe('automatic sign-in for returning customers (JS SDK token)', () => {
    const TOKEN = 'EAAtokenFromTheSdk1234567890';
    const tokenLogin = (app, accessToken = TOKEN) => request(app).post('/api/auth/facebook/token').send({ accessToken });

    it('signs in a customer whose token Facebook confirms was issued to this app', async () => {
      const { app, store, fake } = await fbApp({ id: '7', name: 'Someone', email: 'customer@bettahub.test' });
      const before = store.users.length;
      const res = await tokenLogin(app);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ user: { username: 'demo_customer', role: 'customer' }, redirectTo: '/' });
      expect(res.body.token).toBeTruthy();
      expect(refreshCookie(res)).toBeTruthy();
      expect(store.users.length).toBe(before);
      const check = new URL(fake.calls[0]);
      expect(check.pathname).toBe('/v21.0/debug_token');
      expect(check.searchParams.get('input_token')).toBe(TOKEN);
      expect(check.searchParams.get('access_token')).toBe('app-1|secret-1');
      expect(fake.calls[1]).toContain('appsecret_proof=');
    });

    it('creates the account when the email is new', async () => {
      const { app } = await fbApp({ id: '8', name: 'Maria Clara', email: 'maria@example.com' });
      const res = await tokenLogin(app);
      expect(res.body.user).toMatchObject({ email: 'maria@example.com', fullName: 'Maria Clara', role: 'customer' });
    });

    it('refuses tokens that are invalid or belong to another app, staff, no email and junk', async () => {
      const invalid = await tokenLogin((await fbApp({ email: 'a@b.co' }, { is_valid: false, app_id: 'app-1' })).app);
      expect(invalid.status).toBe(401);
      const otherApp = await fbApp({ email: 'a@b.co' }, { is_valid: true, app_id: 'someone-elses-app' });
      expect((await tokenLogin(otherApp.app)).status).toBe(401);
      expect(otherApp.fake.calls).toHaveLength(1); // never asked "who is this?" with a foreign token
      expect((await tokenLogin((await fbApp({ email: 'admin@bettahub.test' })).app)).status).toBe(403);
      expect((await tokenLogin((await fbApp({ name: 'No Id' })).app)).status).toBe(401); // neither email nor Facebook ID
      expect((await tokenLogin((await fbApp({ id: '9', name: 'Phone Only' })).app)).status).toBe(200); // no email: by Facebook ID
      for (const bad of ['', 'short', 'has spaces and &symbols=1'.repeat(3), 42]) {
        expect((await tokenLogin((await fbApp({ email: 'a@b.co' })).app, bad)).status).toBe(400);
      }
    });

    it('is off until the app keys are set', async () => {
      const { app } = await makePgApp(await createTestDb());
      expect((await tokenLogin(app)).status).toBe(404);
    });
  });
});

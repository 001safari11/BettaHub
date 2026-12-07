import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp } from './helpers.js';

/** A stand-in for Google: answers the code exchange (POST), then "who is this?" (userinfo). */
function fakeGoogle(profile) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    const body = url.includes('/token') ? { access_token: 'g-token' } : profile;
    return { json: async () => body };
  };
  return { calls, fetchImpl };
}

async function googleApp(profile) {
  const fake = fakeGoogle(profile);
  const ctx = await makePgApp(await createTestDb(), { config: { google: { clientId: 'client-1', clientSecret: 'secret-1', fetchImpl: fake.fetchImpl } } });
  return { ...ctx, fake };
}

async function loginWithGoogle(app, { next = '/checkout', state } = {}) {
  const start = await request(app).get(`/api/auth/google?next=${encodeURIComponent(next)}`);
  const sent = new URL(start.headers.location);
  const cookie = start.headers['set-cookie'].find((c) => c.startsWith('bh_google='));
  const back = await request(app).get(`/api/auth/google/callback?code=abc&state=${state ?? sent.searchParams.get('state')}`).set('Cookie', cookie.split(';')[0]);
  return { start, sent, back };
}

const refreshCookie = (res) => res.headers['set-cookie']?.find((c) => c.startsWith('bh_refresh='))?.split(';')[0];

describe('Google login', () => {
  it('stays hidden until the client keys are set', async () => {
    const { app } = await makePgApp(await createTestDb());
    expect((await request(app).get('/api/auth/providers')).body.google).toBe(false);
    expect((await request(app).get('/api/auth/google')).status).toBe(404);
  });

  it('creates a customer from a new Google account and lands back where they were', async () => {
    const { app, fake } = await googleApp({ sub: '1', name: 'Maria Santos', email: 'Maria@Gmail.com', email_verified: true });
    expect((await request(app).get('/api/auth/providers')).body).toEqual({ facebook: false, google: true });
    const { sent, back } = await loginWithGoogle(app);
    expect(sent.origin + sent.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(sent.searchParams.get('scope')).toBe('openid email profile');
    expect(sent.searchParams.get('redirect_uri')).toBe('http://localhost:5173/api/auth/google/callback');
    expect(back.headers.location).toBe('http://localhost:5173/login/google?next=%2Fcheckout');
    expect(fake.calls[0].init.method).toBe('POST'); // the secret goes in the POST body, never a URL
    expect(fake.calls[0].url).not.toContain('secret-1');
    expect(fake.calls[1].init.headers.Authorization).toBe('Bearer g-token');

    const me = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(back));
    expect(me.body.user).toMatchObject({ email: 'maria@gmail.com', fullName: 'Maria Santos', role: 'customer' });
  });

  it('logs an existing customer into their own account by email, without a second account', async () => {
    const { app, store } = await googleApp({ name: 'Someone', email: 'customer@bettahub.test', email_verified: true });
    const before = store.users.length;
    const { back } = await loginWithGoogle(app);
    const me = await request(app).post('/api/auth/refresh').set('Cookie', refreshCookie(back));
    expect(me.body.user.username).toBe('demo_customer');
    expect(store.users.length).toBe(before);
  });

  it('refuses forged answers, unconfirmed emails and staff accounts', async () => {
    const forged = await loginWithGoogle((await googleApp({ email: 'x@y.co', email_verified: true })).app, { state: 'nope' });
    expect(forged.back.headers.location).toBe('http://localhost:5173/login?google=expired');
    expect(refreshCookie(forged.back)).toBeUndefined();

    // An unconfirmed email could belong to someone else: never match an account by it.
    const unverified = await loginWithGoogle((await googleApp({ name: 'X', email: 'customer@bettahub.test', email_verified: false })).app);
    expect(unverified.back.headers.location).toMatch(/google=no-email$/);
    expect(refreshCookie(unverified.back)).toBeUndefined();

    const staff = await loginWithGoogle((await googleApp({ name: 'Admin', email: 'admin@bettahub.test', email_verified: true })).app);
    expect(staff.back.headers.location).toMatch(/google=staff$/);
  });
});

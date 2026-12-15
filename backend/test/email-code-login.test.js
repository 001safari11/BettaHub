import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makeApp, makePgApp } from './helpers.js';

describe('Log in with a code sent to the email', () => {
  let app;
  let store;
  beforeEach(async () => { ({ app, store } = await makePgApp(await createTestDb())); });

  const start = (email) => request(app).post('/api/auth/email/start').send({ email });
  const verify = (body) => request(app).post('/api/auth/email/verify').send(body);

  it('makes one account for a new email, then logs the same account in next time', async () => {
    const first = await start('New.Buyer@Gmail.com');
    expect(first.status).toBe(200);
    expect(first.body.isNew).toBe(true);
    // A new buyer must give their name; the code is still good afterwards.
    expect((await verify({ email: 'new.buyer@gmail.com', code: first.body.demo.code })).body.error.fields).toEqual({ fullName: 'Enter your full name.' });
    const made = await verify({ email: 'new.buyer@gmail.com', code: first.body.demo.code, fullName: 'Maria Santos' });
    expect(made.status).toBe(200);
    expect(made.body.user).toMatchObject({ email: 'new.buyer@gmail.com', fullName: 'Maria Santos', role: 'customer' });
    expect(made.headers['set-cookie'].some((c) => c.startsWith('bh_refresh='))).toBe(true);
    expect((await request(app).get('/api/auth/me').set('Authorization', `Bearer ${made.body.token}`)).status).toBe(200);

    const again = await start('new.buyer@gmail.com');
    expect(again.body.isNew).toBe(false);
    const back = await verify({ email: 'new.buyer@gmail.com', code: again.body.demo.code });
    expect(back.body.user.id).toBe(made.body.user.id);
    expect(store.users.filter((u) => u.email === 'new.buyer@gmail.com')).toHaveLength(1);
  });

  it('logs an existing customer into their own account', async () => {
    const { body } = await start('customer@bettahub.test');
    const res = await verify({ email: 'customer@bettahub.test', code: body.demo.code });
    expect(res.body.user.username).toBe('demo_customer');
  });

  it('refuses wrong, reused and locked codes', async () => {
    const { body } = await start('a@b.co');
    const wrong = body.demo.code === '000000' ? '111111' : '000000';
    expect((await verify({ email: 'a@b.co', code: wrong, fullName: 'A' })).body.error.code).toBe('INVALID_CODE');
    expect((await verify({ email: 'a@b.co', code: body.demo.code, fullName: 'A' })).status).toBe(200);
    expect((await verify({ email: 'a@b.co', code: body.demo.code })).body.error.code).toBe('INVALID_CODE'); // used up

    const next = (await start('c@d.co')).body.demo.code;
    for (let i = 0; i < 5; i += 1) await verify({ email: 'c@d.co', code: next === '000000' ? '111111' : '000000', fullName: 'C' });
    expect((await verify({ email: 'c@d.co', code: next, fullName: 'C' })).body.error.code).toBe('INVALID_CODE'); // locked after 5 misses
  });

  it('sends at most 3 codes per email in 15 minutes', async () => {
    for (let i = 0; i < 3; i += 1) expect((await start('x@y.co')).status).toBe(200);
    expect((await start('x@y.co')).status).toBe(429);
    expect((await start('other@y.co')).status).toBe(200);
  });

  it('never opens a staff account with a code', async () => {
    const res = await start('admin@bettahub.test');
    expect(res.status).toBe(200);
    expect(res.body.demo).toBeUndefined(); // no code was made
    expect((await verify({ email: 'admin@bettahub.test', code: '123456' })).body.error.code).toBe('INVALID_CODE');
  });

  it('needs the database', async () => {
    const mock = (await makeApp()).app;
    expect((await request(mock).post('/api/auth/email/start').send({ email: 'a@b.co' })).status).toBe(503);
  });
});

describe('Password signup', () => {
  it('is closed unless turned on, so no one can claim an email without its code', async () => {
    const { app } = await makePgApp(await createTestDb(), { config: { passwordSignup: false } });
    const res = await request(app).post('/api/auth/signup').send({ fullName: 'X', username: 'someone', email: 'victim@gmail.com', password: 'longenough1' });
    expect(res.status).toBe(404);
  });
});

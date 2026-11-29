import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp } from './helpers.js';

const EMAIL = 'customer@bettahub.test';
const SAME_MESSAGE = 'If an account exists for that email, we sent a 6-digit code. It expires in 10 minutes.';

describe('password reset by OTP', () => {
  let db, app;
  beforeEach(async () => {
    db = await createTestDb();
    ({ app } = await makePgApp(db));
  });
  afterEach(() => vi.useRealTimers());

  const forgot = (email = EMAIL) => request(app).post('/api/auth/password/forgot').send({ email });
  const reset = (code, newPassword = 'brand-new-pass') => request(app).post('/api/auth/password/reset').send({ email: EMAIL, code, newPassword });
  const loginWith = (password) => request(app).post('/api/auth/login').send({ identifier: 'demo_customer', password });

  it('sends a demo code for a real email and stores only its hash', async () => {
    const res = await forgot('Customer@BettaHub.test');
    expect(res.status).toBe(200);
    expect(res.body.message).toBe(SAME_MESSAGE);
    expect(res.body.demo.code).toMatch(/^\d{6}$/);
    const { rows } = await db.query('SELECT code_hash FROM password_reset_otps');
    expect(rows).toHaveLength(1);
    expect(rows[0].code_hash).not.toContain(res.body.demo.code);
  });

  it('answers an unknown email the same way, without a code', async () => {
    const res = await forgot('nobody@mail.com');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: SAME_MESSAGE });
  });

  it('resets the password with the right code, once', async () => {
    const { body } = await forgot();
    const res = await reset(body.demo.code);
    expect(res.status).toBe(200);
    expect((await loginWith('brand-new-pass')).status).toBe(200);
    expect((await loginWith('Customer123!')).status).toBe(401);

    const again = await reset(body.demo.code, 'another-pass-1');
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe('INVALID_CODE');
  });

  it('keeps the new password after a restart', async () => {
    const { body } = await forgot();
    await reset(body.demo.code);
    const restarted = (await makePgApp(db)).app;
    const res = await request(restarted).post('/api/auth/login').send({ identifier: 'demo_customer', password: 'brand-new-pass' });
    expect(res.status).toBe(200);
  });

  it('locks the code after 5 wrong tries', async () => {
    const { body } = await forgot();
    const wrong = body.demo.code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await reset(wrong)).status).toBe(400);
    expect((await reset(body.demo.code)).body.error.code).toBe('INVALID_CODE');
  });

  it('refuses a code after 10 minutes', async () => {
    const { body } = await forgot();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 11 * 60_000);
    expect((await reset(body.demo.code)).status).toBe(400);
  });

  it('creates at most 3 codes per account in 15 minutes', async () => {
    for (let i = 0; i < 3; i++) expect((await forgot()).body.demo).toBeDefined();
    const fourth = await forgot();
    expect(fourth.body).toEqual({ message: SAME_MESSAGE });
    expect((await db.query('SELECT count(*)::int AS n FROM password_reset_otps')).rows[0].n).toBe(3);
  });

  it('only the latest code works', async () => {
    const first = (await forgot()).body.demo.code;
    const second = (await forgot()).body.demo.code;
    if (first !== second) expect((await reset(first)).status).toBe(400);
    expect((await reset(second)).status).toBe(200);
  });

  it('never logs the code', async () => {
    const spies = ['log', 'info', 'warn', 'error'].map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const { body } = await forgot();
    const logged = spies.flatMap((s) => s.mock.calls.flat()).map(String).join('\n');
    spies.forEach((s) => s.mockRestore());
    expect(logged).not.toContain(body.demo.code);
  });

  it('validates the reset body', async () => {
    const res = await request(app).post('/api/auth/password/reset').send({ email: EMAIL, code: '12ab', newPassword: 'short' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['code', 'newPassword']);
  });
});

import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createMailer } from '../src/mail/mailer.js';
import { createTestDb, makePgApp } from './helpers.js';

describe('mailer modes', () => {
  it('shows the code on the page only outside production', async () => {
    const demo = createMailer({});
    expect(demo.mode).toBe('demo');
    expect(await demo.sendPasswordResetOtp({ to: 'a@b.ph', name: 'A', userId: 'u', code: '123456' })).toEqual({ demoCode: '123456' });
  });

  it('never hands out a code in production without an email provider', async () => {
    const off = createMailer({ production: true });
    expect(off.mode).toBe('off');
    await expect(off.sendPasswordResetOtp({ to: 'a@b.ph', name: 'A', userId: 'u', code: '123456' })).rejects.toThrow(/not configured/);
  });

  it('answers "forgot password" without a code when email is off', async () => {
    const db = await createTestDb();
    const { app } = await makePgApp(db, { mailer: createMailer({ production: true }) });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).post('/api/auth/password/forgot').send({ email: 'customer@bettahub.test' });
    spy.mockRestore();
    expect(res.status).toBe(200);
    expect(res.body).not.toHaveProperty('demo');
  });
});

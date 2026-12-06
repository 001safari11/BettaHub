import { describe, it, expect } from 'vitest';
import { createXenditProvider } from '../src/payments/xendit.js';
import request from 'supertest';
import { createPaymentProvider, loadPaymentConfig } from '../src/payments/index.js';
import { setupChecklist } from '../src/routes/account.js';
import { makeApp, asCustomer, placeOrder } from './helpers.js';

function recordingFetch(response, status = 200) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { ok: status < 400, status, json: async () => response };
  };
  return { calls, fetchImpl };
}

describe('Xendit Payment Sessions client', () => {
  it('creates a PH payment-link session with basic auth', async () => {
    const { calls, fetchImpl } = recordingFetch({ payment_session_id: 'ps-1', payment_link_url: 'https://dev.xen.to/abc', status: 'ACTIVE', expires_at: '2026-11-29T10:00:00Z', amount: 960, reference_id: 'BH-1003-1' });
    const xendit = createXenditProvider({ secretKey: 'xnd_development_secret', fetchImpl });
    const session = await xendit.createSession({
      referenceId: 'BH-1003-1', amount: 960, currency: 'PHP', description: 'BettaHub order BH-1003',
      customer: { id: '00000000-0000-4000-8000-000000000001', email: 'customer@bettahub.test', name: 'Demo Customer' },
      expiresAt: '2026-11-29T10:00:00.000Z', successUrl: 'https://shop.example/ok', cancelUrl: 'https://shop.example/cancel',
    });
    expect(calls[0].url).toBe('https://api.xendit.co/sessions');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers.Authorization).toBe(`Basic ${Buffer.from('xnd_development_secret:').toString('base64')}`);
    expect(JSON.parse(calls[0].init.body)).toEqual({
      reference_id: 'BH-1003-1', session_type: 'PAY', mode: 'PAYMENT_LINK', amount: 960, currency: 'PHP', country: 'PH',
      description: 'BettaHub order BH-1003', expires_at: '2026-11-29T10:00:00.000Z',
      customer: { reference_id: '00000000-0000-4000-8000-000000000001', type: 'INDIVIDUAL', email: 'customer@bettahub.test', individual_detail: { given_names: 'Demo Customer' } },
      success_return_url: 'https://shop.example/ok', cancel_return_url: 'https://shop.example/cancel',
    });
    expect(session).toEqual({ id: 'ps-1', referenceId: 'BH-1003-1', amount: 960, status: 'ACTIVE', checkoutUrl: 'https://dev.xen.to/abc', expiresAt: '2026-11-29T10:00:00Z' });
  });

  it('leaves out return URLs that are not HTTPS (Xendit requires HTTPS)', async () => {
    const { calls, fetchImpl } = recordingFetch({ payment_session_id: 'ps-1', status: 'ACTIVE' });
    const xendit = createXenditProvider({ secretKey: 'k', fetchImpl });
    await xendit.createSession({ referenceId: 'r', amount: 1, currency: 'PHP', customer: { id: 'u', email: 'a@b.co', name: 'A' }, expiresAt: 'x', successUrl: 'http://localhost:5173/x', cancelUrl: 'http://localhost:5173/y' });
    const body = JSON.parse(calls[0].init.body);
    expect(body).not.toHaveProperty('success_return_url');
    expect(body).not.toHaveProperty('cancel_return_url');
  });

  it('reads a session by id', async () => {
    const { calls, fetchImpl } = recordingFetch({ payment_session_id: 'ps-9', reference_id: 'BH-1003-1', status: 'COMPLETED', amount: 960 });
    const xendit = createXenditProvider({ secretKey: 'k', fetchImpl });
    const s = await xendit.getSession('ps-9');
    expect(calls[0].url).toBe('https://api.xendit.co/sessions/ps-9');
    expect(s).toMatchObject({ id: 'ps-9', status: 'COMPLETED', amount: 960, referenceId: 'BH-1003-1' });
  });

  it('throws a clear error on an API failure without leaking the key', async () => {
    const { fetchImpl } = recordingFetch({ error_code: 'INVALID_API_KEY', message: 'bad key' }, 401);
    const xendit = createXenditProvider({ secretKey: 'xnd_development_secret', fetchImpl });
    await expect(xendit.getSession('ps-1')).rejects.toThrow(/Xendit 401 INVALID_API_KEY/);
    await expect(xendit.getSession('ps-1')).rejects.not.toThrow(/xnd_development_secret/);
  });
});

describe('payment configuration', () => {
  it('uses demo mode without a key outside production', () => {
    expect(loadPaymentConfig({}).mode).toBe('demo');
  });

  it('never uses demo payments in production: online payment is off instead', () => {
    expect(loadPaymentConfig({ NODE_ENV: 'production' }).mode).toBe('unavailable');
  });

  it('refuses a live key outside production', () => {
    expect(() => loadPaymentConfig({ XENDIT_SECRET_KEY: 'xnd_production_abc', XENDIT_WEBHOOK_TOKEN: 't' })).toThrow(/live/);
  });

  it('switches online payment off when the key is not a Xendit key (a password pasted into the wrong row), without echoing it', () => {
    const cfg = loadPaymentConfig({ NODE_ENV: 'production', XENDIT_SECRET_KEY: 'MyDbPassw0rd!', XENDIT_WEBHOOK_TOKEN: 't' });
    expect(cfg.mode).toBe('unavailable');
    expect(cfg.reason).toMatch(/not a Xendit secret key/);
    expect(JSON.stringify(cfg)).not.toContain('MyDbPassw0rd!');
  });

  it('tells the buyer online payment is not available yet, and the admin checklist says why', async () => {
    const { app } = await makeApp({ payments: createPaymentProvider({ mode: 'unavailable' }, { appUrl: 'http://x' }) });
    const token = await asCustomer(app);
    const order = (await placeOrder(app, token)).body.order;
    const res = await request(app).post(`/api/account/orders/${order.number}/pay`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PAYMENTS_UNAVAILABLE');
    expect(setupChecklist({ products: [], productPhotos: new Map() }, { payments: 'unavailable' }).map((i) => i.text).join(' ')).toMatch(/Online payment is off/);
  });

  it('requires a webhook token whenever Xendit is used', () => {
    expect(() => loadPaymentConfig({ XENDIT_SECRET_KEY: 'xnd_development_abc' })).toThrow(/XENDIT_WEBHOOK_TOKEN/);
    expect(loadPaymentConfig({ XENDIT_SECRET_KEY: 'xnd_development_abc', XENDIT_WEBHOOK_TOKEN: 't' }).mode).toBe('xendit');
  });
});

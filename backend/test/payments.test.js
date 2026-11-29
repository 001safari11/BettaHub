import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asCustomer, makeApp, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const stockOf = (store, id) => store.products.find((p) => p.id === id).stock;

/** A provider double that behaves like Xendit: the session status lives on "their" side. */
function fakeXendit() {
  const sessions = new Map();
  let n = 0;
  return {
    mode: 'xendit',
    sessions,
    created: [],
    async createSession(input) {
      const id = `ps-${String(++n).padStart(24, '0')}`;
      const s = { id, referenceId: input.referenceId, amount: input.amount, status: 'ACTIVE', checkoutUrl: `https://dev.xen.to/${id}`, expiresAt: input.expiresAt };
      sessions.set(id, s);
      this.created.push(input);
      return { ...s };
    },
    async getSession(id) {
      const s = sessions.get(id);
      if (!s) throw new Error('not found');
      return { ...s };
    },
  };
}

async function orderWithSession(opts) {
  const ctx = await makeApp(opts);
  const token = await asCustomer(ctx.app);
  const order = (await placeOrder(ctx.app, token)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(token));
  return { ...ctx, token, order, pay };
}

const webhook = (app, sessionId, { token = 'test-webhook-token', status = 'COMPLETED', amount } = {}) =>
  request(app).post('/api/payments/xendit/webhook').set('x-callback-token', token)
    .send({ event: 'payment_session.completed', data: { payment_session_id: sessionId, status, amount } });

describe('starting a payment', () => {
  it('creates a session for the server-side total, not a client amount', async () => {
    const xendit = fakeXendit();
    const { pay, order } = await orderWithSession({ payments: xendit });
    expect(pay.status).toBe(201);
    expect(pay.body.payment).toMatchObject({ status: 'pending', amount: order.total, checkoutUrl: expect.stringMatching(/^https:\/\/dev\.xen\.to\//) });
    expect(xendit.created[0]).toMatchObject({ amount: 1050, currency: 'PHP', referenceId: expect.stringMatching(/^BH-1003-/) });
  });

  it('reuses an active session instead of creating a second one', async () => {
    const xendit = fakeXendit();
    const { app, token, order, pay } = await orderWithSession({ payments: xendit });
    const again = await request(app).post(`/api/account/orders/${order.number}/pay`).set(auth(token));
    expect(again.status).toBe(200);
    expect(again.body.payment.id).toBe(pay.body.payment.id);
    expect(xendit.created).toHaveLength(1);
  });

  it('refuses to pay a cancelled order or someone else\'s order', async () => {
    const { app, token, order } = await orderWithSession({ payments: fakeXendit() });
    await request(app).post(`/api/account/orders/${order.number}/cancel`).set(auth(token));
    const res = await request(app).post(`/api/account/orders/${order.number}/pay`).set(auth(token));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_PAYABLE');
    const other = (await request(app).post('/api/auth/signup').send({ fullName: 'Other', username: 'other', email: 'o@mail.com', password: 'longenough1' })).body.token;
    expect((await request(app).post('/api/account/orders/BH-1001/pay').set(auth(other))).status).toBe(404);
  });

  it('reports a provider outage without changing the order', async () => {
    const broken = { mode: 'xendit', createSession: async () => { throw new Error('ECONNRESET'); }, getSession: async () => ({}) };
    const { pay, store, order } = await orderWithSession({ payments: broken });
    expect(pay.status).toBe(502);
    expect(pay.body.error.code).toBe('PAYMENT_PROVIDER');
    expect(store.orders.find((o) => o.number === order.number).paymentStatus).toBe('unpaid');
  });
});

describe('Xendit webhook', () => {
  it('marks the order paid only after Xendit confirms the session', async () => {
    const xendit = fakeXendit();
    const { app, store, order, pay } = await orderWithSession({ payments: xendit });
    xendit.sessions.get(pay.body.payment.providerSessionId).status = 'COMPLETED';
    const res = await webhook(app, pay.body.payment.providerSessionId);
    expect(res.status).toBe(200);
    const o = store.orders.find((x) => x.number === order.number);
    expect(o).toMatchObject({ paymentStatus: 'paid', status: 'processing' });
    expect(o.statusHistory.map((h) => h.status)).toEqual(['pending', 'processing']);
  });

  it('ignores a forged "completed" webhook when Xendit still says ACTIVE', async () => {
    const { app, store, order, pay } = await orderWithSession({ payments: fakeXendit() });
    await webhook(app, pay.body.payment.providerSessionId, { status: 'COMPLETED' });
    expect(store.orders.find((x) => x.number === order.number).paymentStatus).toBe('unpaid');
  });

  it('rejects a webhook with the wrong verification token', async () => {
    const xendit = fakeXendit();
    const { app, store, order, pay } = await orderWithSession({ payments: xendit });
    xendit.sessions.get(pay.body.payment.providerSessionId).status = 'COMPLETED';
    const res = await webhook(app, pay.body.payment.providerSessionId, { token: 'nope' });
    expect(res.status).toBe(401);
    expect(store.orders.find((x) => x.number === order.number).paymentStatus).toBe('unpaid');
  });

  it('handles the same webhook twice without double-processing', async () => {
    const xendit = fakeXendit();
    const { app, store, order, pay } = await orderWithSession({ payments: xendit });
    const id = pay.body.payment.providerSessionId;
    xendit.sessions.get(id).status = 'COMPLETED';
    await Promise.all([webhook(app, id), webhook(app, id)]);
    await webhook(app, id);
    const o = store.orders.find((x) => x.number === order.number);
    expect(o.statusHistory.filter((h) => h.status === 'processing')).toHaveLength(1);
    expect(store.payments.filter((p) => p.orderId === o.id && p.status === 'paid')).toHaveLength(1);
  });

  it('does not mark paid when the confirmed amount differs from the order', async () => {
    const xendit = fakeXendit();
    const { app, store, order, pay } = await orderWithSession({ payments: xendit });
    const s = xendit.sessions.get(pay.body.payment.providerSessionId);
    Object.assign(s, { status: 'COMPLETED', amount: 1 });
    await webhook(app, s.id);
    expect(store.orders.find((x) => x.number === order.number).paymentStatus).toBe('unpaid');
    expect(store.payments.find((p) => p.providerSessionId === s.id).status).toBe('needs_review');
  });

  it('acknowledges an unknown session without changes', async () => {
    const { app } = await orderWithSession({ payments: fakeXendit() });
    expect((await webhook(app, 'ps-unknown')).status).toBe(200);
  });

  it('cancels the order and releases stock when the session expires', async () => {
    const xendit = fakeXendit();
    const { app, store, order, pay } = await orderWithSession({ payments: xendit });
    expect(stockOf(store, 'prd-001')).toBe(2);
    xendit.sessions.get(pay.body.payment.providerSessionId).status = 'EXPIRED';
    await webhook(app, pay.body.payment.providerSessionId, { status: 'EXPIRED' });
    const o = store.orders.find((x) => x.number === order.number);
    expect(o.status).toBe('cancelled');
    expect(stockOf(store, 'prd-001')).toBe(4);
  });

  it('blocks customer cancellation once paid', async () => {
    const xendit = fakeXendit();
    const { app, token, order, pay } = await orderWithSession({ payments: xendit });
    xendit.sessions.get(pay.body.payment.providerSessionId).status = 'COMPLETED';
    await webhook(app, pay.body.payment.providerSessionId);
    const res = await request(app).post(`/api/account/orders/${order.number}/cancel`).set(auth(token));
    expect(res.status).toBe(409);
  });
});

describe('checking a payment after returning from checkout', () => {
  it('asks Xendit for the status and settles the order', async () => {
    const xendit = fakeXendit();
    const { app, token, order, pay } = await orderWithSession({ payments: xendit });
    const before = await request(app).post(`/api/account/orders/${order.number}/payment/check`).set(auth(token));
    expect(before.body.order.paymentStatus).toBe('unpaid');
    xendit.sessions.get(pay.body.payment.providerSessionId).status = 'COMPLETED';
    const after = await request(app).post(`/api/account/orders/${order.number}/payment/check`).set(auth(token));
    expect(after.body.order).toMatchObject({ paymentStatus: 'paid', status: 'processing' });
    expect(after.body.order.payment.status).toBe('paid');
  });
});

describe('demo payments (no Xendit keys)', () => {
  it('simulates a successful payment through the same settlement path', async () => {
    const { app, token, store, order, pay } = await orderWithSession();
    expect(pay.body.payment.checkoutUrl).toBe(`http://localhost:5173/pay/demo/${pay.body.payment.providerSessionId}`);
    const res = await request(app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(token)).send({ outcome: 'paid' });
    expect(res.status).toBe(200);
    expect(store.orders.find((x) => x.number === order.number).paymentStatus).toBe('paid');
  });

  it('does not let another user simulate a payment', async () => {
    const { app, pay } = await orderWithSession();
    const other = (await request(app).post('/api/auth/signup').send({ fullName: 'Other', username: 'other', email: 'o@mail.com', password: 'longenough1' })).body.token;
    const res = await request(app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(other)).send({ outcome: 'paid' });
    expect(res.status).toBe(404);
  });

  it('turns the simulator off when Xendit is configured', async () => {
    const { app, token, pay } = await orderWithSession({ payments: fakeXendit() });
    const res = await request(app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(token)).send({ outcome: 'paid' });
    expect(res.status).toBe(404);
  });
});

describe('payment history', () => {
  it("lists only the customer's own payments, newest first", async () => {
    const { app, token, pay } = await orderWithSession();
    const res = await request(app).get('/api/account/payments').set(auth(token));
    expect(res.body.items[0]).toMatchObject({ id: pay.body.payment.id, orderNumber: 'BH-1003', status: 'pending' });
    expect(res.body.items.map((p) => p.orderNumber)).toEqual(['BH-1003', 'BH-1002', 'BH-1001']);
  });
});

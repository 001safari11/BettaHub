import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, asCustomer, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function orderWithSession(db) {
  const ctx = await makePgApp(db);
  const token = await asCustomer(ctx.app);
  const order = (await placeOrder(ctx.app, token)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(token));
  return { ...ctx, token, order, sessionId: pay.body.payment.providerSessionId };
}
const simulate = (ctx, outcome) => request(ctx.app).post(`/api/payments/demo/${ctx.sessionId}/simulate`).set(auth(ctx.token)).send({ outcome });

async function afterRestart(db, number) {
  const { app } = await makePgApp(db);
  const token = await asCustomer(app);
  const order = (await request(app).get(`/api/account/orders/${number}`).set(auth(token))).body.order;
  const payments = (await request(app).get('/api/account/payments').set(auth(token))).body.items;
  return { order, payments };
}

describe('payments on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('keeps a new checkout session', async () => {
    const ctx = await orderWithSession(db);
    const { order, payments } = await afterRestart(db, ctx.order.number);
    expect(order.payment).toMatchObject({ status: 'pending', providerSessionId: ctx.sessionId });
    expect(payments.find((p) => p.providerSessionId === ctx.sessionId)).toMatchObject({ amount: ctx.order.total, status: 'pending' });
  });

  it('keeps a completed payment and the order moving to processing', async () => {
    const ctx = await orderWithSession(db);
    expect((await simulate(ctx, 'paid')).status).toBe(200);
    const { order, payments } = await afterRestart(db, ctx.order.number);
    expect(order).toMatchObject({ status: 'processing', paymentStatus: 'paid', paymentReference: ctx.sessionId });
    expect(payments.find((p) => p.providerSessionId === ctx.sessionId)).toMatchObject({ status: 'paid', paidAt: expect.any(String) });
  });

  it('keeps an expired checkout cancelling the order and releasing its stock', async () => {
    const ctx = await orderWithSession(db);
    const stock = async () => (await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock;
    const held = await stock();
    await simulate(ctx, 'expired');
    expect(await stock()).toBe(held + 2);
    const { order } = await afterRestart(db, ctx.order.number);
    expect(order.status).toBe('cancelled');
    expect(order.statusHistory.at(-1)).toMatchObject({ status: 'cancelled', reason: 'payment_expired' });
  });

  it('changes nothing when the same session is settled twice', async () => {
    const ctx = await orderWithSession(db);
    await simulate(ctx, 'paid');
    const rows = async () => (await db.query('SELECT status, paid_at FROM payments WHERE provider_session_id = $1', [ctx.sessionId])).rows;
    const first = await rows();
    await request(ctx.app).post(`/api/account/orders/${ctx.order.number}/payment/check`).set(auth(ctx.token));
    expect(await rows()).toEqual(first);
    const history = await db.query('SELECT count(*)::int AS n FROM order_status_history o JOIN orders ON orders.id = o.order_id WHERE orders.number = $1', [ctx.order.number]);
    expect(history.rows[0].n).toBe(2); // pending, processing
  });
});

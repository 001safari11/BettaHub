import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, asCustomer, asAdmin, placeOrder } from './helpers.js';
import { createWrites } from '../src/db/writes.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const stockInDb = async (db, id) => (await db.query('SELECT stock FROM products WHERE id = $1', [id])).rows[0].stock;

async function setup(db) {
  const ctx = await makePgApp(db);
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}

async function paidOrder(ctx) {
  const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(ctx.customer));
  await request(ctx.app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(ctx.customer)).send({ outcome: 'paid' });
  return order;
}

/** A second server on the same database: what a restart would see. */
async function afterRestart(db, number, as = 'customer') {
  const ctx = await setup(db);
  const path = as === 'admin' ? `/api/admin/orders/${number}` : `/api/account/orders/${number}`;
  return (await request(ctx.app).get(path).set(auth(ctx[as]))).body.order;
}

describe('order changes on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('keeps a customer cancellation and puts the stock back', async () => {
    const ctx = await setup(db);
    const before = await stockInDb(db, 'prd-001');
    const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const res = await request(ctx.app).post(`/api/account/orders/${order.number}/cancel`).set(auth(ctx.customer));
    expect(res.status).toBe(200);
    expect(await stockInDb(db, 'prd-001')).toBe(before);
    const saved = await afterRestart(db, order.number);
    expect(saved.status).toBe('cancelled');
    expect(saved.statusHistory.map((h) => h.status)).toEqual(['pending', 'cancelled']);
  });

  it('keeps admin status changes, tracking number and who made them', async () => {
    const ctx = await setup(db);
    const order = await paidOrder(ctx);
    const res = await request(ctx.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(ctx.admin))
      .send({ status: 'shipped', trackingNumber: 'JT-TEST-1' });
    expect(res.status).toBe(200);
    const saved = await afterRestart(db, order.number, 'admin');
    expect(saved).toMatchObject({ status: 'shipped', paymentStatus: 'paid', trackingNumber: 'JT-TEST-1' });
    expect(saved.statusHistory.at(-1)).toMatchObject({ status: 'shipped', by: '00000000-0000-4000-8000-000000000002' });
  });

  it('keeps a changed tracking number', async () => {
    const ctx = await setup(db);
    const order = await paidOrder(ctx);
    await request(ctx.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(ctx.admin)).send({ status: 'shipped', trackingNumber: 'JT-TEST-1' });
    await request(ctx.app).patch(`/api/admin/orders/${order.number}/tracking`).set(auth(ctx.admin)).send({ trackingNumber: 'JT-TEST-2' });
    expect((await afterRestart(db, order.number, 'admin')).trackingNumber).toBe('JT-TEST-2');
  });

  it('keeps an admin cancellation of a paid order as refund due, with stock back', async () => {
    const ctx = await setup(db);
    const before = await stockInDb(db, 'prd-001');
    const order = await paidOrder(ctx);
    await request(ctx.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(ctx.admin)).send({ status: 'cancelled', note: 'Fish died before shipping' });
    expect(await stockInDb(db, 'prd-001')).toBe(before);
    const saved = await afterRestart(db, order.number, 'admin');
    expect(saved).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_due' });
    expect(saved.statusHistory.at(-1)).toMatchObject({ status: 'cancelled', note: 'Fish died before shipping' });
  });

  it('puts stock back once when the same order is cancelled twice at once', async () => {
    const ctx = await setup(db);
    const before = await stockInDb(db, 'prd-001');
    const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const cancel = () => request(ctx.app).post(`/api/account/orders/${order.number}/cancel`).set(auth(ctx.customer));
    const results = await Promise.all([cancel(), cancel()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await stockInDb(db, 'prd-001')).toBe(before);
  });

  it('cancels in the database only once, whatever two callers saw', async () => {
    const ctx = await setup(db);
    const before = await stockInDb(db, 'prd-001');
    const placed = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const order = structuredClone(ctx.store.orders.find((o) => o.number === placed.number)); // both callers saw "pending"
    const writes = createWrites(db);
    const entry = { status: 'cancelled', at: new Date().toISOString() };
    await writes.cancelOrder(order, entry, { paymentStatus: 'unpaid' });
    await expect(writes.cancelOrder(order, entry, { paymentStatus: 'unpaid' })).rejects.toMatchObject({ status: 409 });
    expect(await stockInDb(db, 'prd-001')).toBe(before);
  });

  it('refuses an admin cancel based on a stale copy, keeping the payment', async () => {
    const [a, b] = await Promise.all([setup(db), setup(db)]);
    const order = (await placeOrder(a.app, a.customer)).body.order;
    // Server B learns about the order while it is still unpaid...
    b.store.orders.push(structuredClone(a.store.orders.find((o) => o.number === order.number)));
    // ...then it is paid through server A.
    const pay = await request(a.app).post(`/api/account/orders/${order.number}/pay`).set(auth(a.customer));
    await request(a.app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(a.customer)).send({ outcome: 'paid' });
    const res = await request(b.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(b.admin)).send({ status: 'cancelled' });
    expect(res.status).toBe(409);
    const { rows } = await db.query('SELECT status, payment_status FROM orders WHERE number = $1', [order.number]);
    expect(rows[0]).toEqual({ status: 'processing', payment_status: 'paid' });
  });

  it('refuses a status change based on a stale copy', async () => {
    const [a, b] = await Promise.all([setup(db), setup(db)]);
    const order = await paidOrder(a);
    b.store.orders.push(structuredClone(a.store.orders.find((o) => o.number === order.number)));
    await request(a.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(a.admin)).send({ status: 'shipped', trackingNumber: 'JT-A' });
    const res = await request(b.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(b.admin)).send({ status: 'shipped', trackingNumber: 'JT-B' });
    expect(res.status).toBe(409);
    expect((await db.query('SELECT tracking_number FROM orders WHERE number = $1', [order.number])).rows[0].tracking_number).toBe('JT-A');
  });

  it('keeps the order payment status when a refund is sent', async () => {
    const ctx = await setup(db);
    const ask = await request(ctx.app).post('/api/account/orders/BH-1001/refund-request').set(auth(ctx.customer))
      .send({ reason: 'dead_on_arrival', details: 'The veiltail was not moving when I opened the box.', items: [{ productId: 'prd-006', quantity: 1 }] });
    const number = ask.body.refund.number;
    await request(ctx.app).patch(`/api/admin/refunds/${number}`).set(auth(ctx.admin)).send({ status: 'approved', amount: 180 });
    const sent = await request(ctx.app).patch(`/api/admin/refunds/${number}`).set(auth(ctx.admin)).send({ status: 'refunded', reference: 'xnd-refund-1' });
    expect(sent.status).toBe(200);
    expect((await afterRestart(db, 'BH-1001')).paymentStatus).toBe('partially_refunded');
  });
});

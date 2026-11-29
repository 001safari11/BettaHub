import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, asCustomer, asAdmin, placeOrder } from './helpers.js';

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

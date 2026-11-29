import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}
const ask = (ctx, number, body) => request(ctx.app).post(`/api/account/orders/${number}/refund-request`).set(auth(ctx.customer))
  .send({ reason: 'dead_on_arrival', details: 'The veiltail was not moving when I opened the box.', items: [{ productId: 'prd-006', quantity: 1 }], ...body });
const decide = (ctx, number, body) => request(ctx.app).patch(`/api/admin/refunds/${number}`).set(auth(ctx.admin)).send(body);

async function refundDueOrder(ctx) {
  const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(ctx.customer));
  await request(ctx.app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(ctx.customer)).send({ outcome: 'paid' });
  await request(ctx.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(ctx.admin)).send({ status: 'cancelled', note: 'Out of stock after all' });
  return order;
}

describe('refund requests', () => {
  it('lets a customer request a refund for items of a delivered order', async () => {
    const ctx = await setup();
    const res = await ask(ctx, 'BH-1001');
    expect(res.status).toBe(201);
    expect(res.body.refund).toMatchObject({ number: 'RF-1001', orderNumber: 'BH-1001', status: 'pending', reason: 'dead_on_arrival', requestedAmount: 180 });
    expect(res.body.refund.items).toEqual([{ productId: 'prd-006', name: 'Super Red Veiltail', quantity: 1, unitPrice: 180 }]);
    const mine = await request(ctx.app).get('/api/account/refunds').set(auth(ctx.customer));
    expect(mine.body.items.map((r) => r.number)).toEqual(['RF-1001']);
    const order = await request(ctx.app).get('/api/account/orders/BH-1001').set(auth(ctx.customer));
    expect(order.body.order.refund).toMatchObject({ number: 'RF-1001', status: 'pending' });
  });

  it('refuses orders that are not delivered or refund-due, and one open request per order', async () => {
    const ctx = await setup();
    expect((await ask(ctx, 'BH-1002', { items: [{ productId: 'prd-001', quantity: 1 }] })).body.error.code).toBe('NOT_REFUNDABLE');
    await ask(ctx, 'BH-1001');
    expect((await ask(ctx, 'BH-1001')).body.error.code).toBe('REFUND_OPEN');
  });

  it('validates items, quantities and details', async () => {
    const ctx = await setup();
    const tooMany = await ask(ctx, 'BH-1001', { items: [{ productId: 'prd-006', quantity: 2 }] });
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.fields).toHaveProperty('items');
    const notInOrder = await ask(ctx, 'BH-1001', { items: [{ productId: 'prd-001', quantity: 1 }] });
    expect(notInOrder.body.error.fields).toHaveProperty('items');
    const vague = await ask(ctx, 'BH-1001', { details: 'bad', reason: 'whatever' });
    expect(Object.keys(vague.body.error.fields).sort()).toEqual(['details', 'reason']);
  });

  it("hides other customers' orders", async () => {
    const ctx = await setup();
    const other = (await request(ctx.app).post('/api/auth/signup').send({ fullName: 'Other', username: 'other', email: 'o@mail.com', password: 'longenough1' })).body.token;
    const res = await request(ctx.app).post('/api/account/orders/BH-1001/refund-request').set(auth(other)).send({ reason: 'other', details: 'Not my order at all.', items: [] });
    expect(res.status).toBe(404);
  });

  it('covers the whole order when a paid order was cancelled by the shop', async () => {
    const ctx = await setup();
    const order = await refundDueOrder(ctx);
    const res = await ask(ctx, order.number, { reason: 'order_cancelled', details: 'Shop cancelled my paid order.', items: undefined });
    expect(res.body.refund).toMatchObject({ requestedAmount: order.total, status: 'pending' });
  });

  it('approves an amount, then marks it refunded and updates the order payment', async () => {
    const ctx = await setup();
    const { refund } = (await ask(ctx, 'BH-1001')).body;
    expect((await decide(ctx, refund.number, { status: 'approved', amount: 99999 })).body.error.fields).toHaveProperty('amount');
    const approved = await decide(ctx, refund.number, { status: 'approved', amount: 180, note: 'Sorry about the fish.' });
    expect(approved.body.refund).toMatchObject({ status: 'approved', approvedAmount: 180, adminNote: 'Sorry about the fish.' });
    expect((await decide(ctx, refund.number, { status: 'refunded' })).body.error.fields).toHaveProperty('reference');
    const done = await decide(ctx, refund.number, { status: 'refunded', reference: 'xnd-refund-123' });
    expect(done.body.refund).toMatchObject({ status: 'refunded', reference: 'xnd-refund-123' });
    const order = ctx.store.orders.find((o) => o.number === 'BH-1001');
    expect(order.paymentStatus).toBe('partially_refunded');
  });

  it('marks a full refund of a refund-due order as refunded', async () => {
    const ctx = await setup();
    const order = await refundDueOrder(ctx);
    const { refund } = (await ask(ctx, order.number, { reason: 'order_cancelled', details: 'Shop cancelled my paid order.', items: undefined })).body;
    await decide(ctx, refund.number, { status: 'approved', amount: order.total });
    await decide(ctx, refund.number, { status: 'refunded', reference: 'xnd-refund-9' });
    expect(ctx.store.orders.find((o) => o.number === order.number).paymentStatus).toBe('refunded');
  });

  it('rejects with a reason and allows a new request afterwards', async () => {
    const ctx = await setup();
    const { refund } = (await ask(ctx, 'BH-1001')).body;
    expect((await decide(ctx, refund.number, { status: 'rejected' })).body.error.fields).toHaveProperty('note');
    const res = await decide(ctx, refund.number, { status: 'rejected', note: 'No unboxing video was sent.' });
    expect(res.body.refund.status).toBe('rejected');
    expect((await decide(ctx, refund.number, { status: 'approved', amount: 10 })).status).toBe(409);
    expect((await ask(ctx, 'BH-1001')).status).toBe(201);
  });

  it('lists refunds for admins only, filterable, and counts open ones', async () => {
    const ctx = await setup();
    await ask(ctx, 'BH-1001');
    const list = await request(ctx.app).get('/api/admin/refunds?status=pending').set(auth(ctx.admin));
    expect(list.body.items).toEqual([expect.objectContaining({ number: 'RF-1001', customer: expect.objectContaining({ email: 'customer@bettahub.test' }) })]);
    expect((await request(ctx.app).get('/api/admin/refunds').set(auth(ctx.customer))).status).toBe(403);
    const summary = await request(ctx.app).get('/api/admin/summary').set(auth(ctx.admin));
    expect(summary.body.openRefunds).toBe(1);
  });
});

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

const address = { fullName: 'Demo Customer', phone: '0917 123 4567', line1: '12 Sampaguita St, Brgy. Uno', city: 'Quezon City', province: 'Metro Manila', postalCode: '1100' };

async function login(app, identifier, password) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password });
  return res.body.token;
}
const asCustomer = (app) => login(app, 'demo_customer', 'Customer123!');

function place(app, token, body) {
  return request(app).post('/api/orders').set('Authorization', `Bearer ${token}`).send({
    items: [{ productId: 'prd-001', quantity: 2 }],
    shippingMethodId: 'ship-jnt',
    shippingAddress: address,
    clientRequestId: crypto.randomUUID(),
    ...body,
  });
}

const stockOf = (store, id) => store.products.find((p) => p.id === id).stock;

describe('placing orders', () => {
  it('creates an order priced by the server and reduces stock', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const res = await place(app, token, { promoCode: 'WELCOME10', total: 1, items: [{ productId: 'prd-001', quantity: 2, price: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.order).toMatchObject({
      number: 'BH-1003', status: 'pending', paymentStatus: 'unpaid',
      subtotal: 900, discount: 90, promoCode: 'WELCOME10', shippingFee: 150, total: 960,
    });
    expect(res.body.order.items).toEqual([{ productId: 'prd-001', name: 'Blue Rim Halfmoon', sku: 'BH-F-001', unitPrice: 450, quantity: 2, lineTotal: 900 }]);
    expect(res.body.order.shippingMethod.provider).toBe('J&T Express');
    expect(stockOf(store, 'prd-001')).toBe(2);
  });

  it('keeps the price paid when the listing changes later', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const { body } = await place(app, token);
    store.products.find((p) => p.id === 'prd-001').price = 999;
    const detail = await request(app).get(`/api/account/orders/${body.order.number}`).set('Authorization', `Bearer ${token}`);
    expect(detail.body.order.items[0].unitPrice).toBe(450);
  });

  it('requires a logged-in customer', async () => {
    const { app } = await makeApp();
    expect((await request(app).post('/api/orders').send({})).status).toBe(401);
    const admin = await login(app, 'demo_admin', 'Admin123!');
    expect((await place(app, admin)).status).toBe(403);
  });

  it('refuses an order larger than stock and leaves stock untouched', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const res = await place(app, token, { items: [{ productId: 'prd-007', quantity: 2 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STOCK_CHANGED');
    expect(res.body.error.issues[0]).toMatchObject({ productId: 'prd-007', available: 1 });
    expect(stockOf(store, 'prd-007')).toBe(1);
  });

  it('sells the last unit only once', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const one = { items: [{ productId: 'prd-007', quantity: 1 }] };
    const [a, b] = await Promise.all([place(app, token, one), place(app, token, one)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(stockOf(store, 'prd-007')).toBe(0);
  });

  it('returns the same order when the same request is sent twice', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const clientRequestId = crypto.randomUUID();
    const first = await place(app, token, { clientRequestId });
    const again = await place(app, token, { clientRequestId });
    expect(again.status).toBe(200);
    expect(again.body.order.number).toBe(first.body.order.number);
    expect(stockOf(store, 'prd-001')).toBe(2);
    expect(store.orders).toHaveLength(3);
  });

  it('requires a shipping method and a complete PH address', async () => {
    const { app } = await makeApp();
    const token = await asCustomer(app);
    const res = await place(app, token, { shippingMethodId: undefined, shippingAddress: { ...address, phone: '12345', postalCode: '11' } });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['shippingAddress.phone', 'shippingAddress.postalCode', 'shippingMethodId']);
  });

  it('rejects an empty cart', async () => {
    const { app } = await makeApp();
    const token = await asCustomer(app);
    expect((await place(app, token, { items: [] })).status).toBe(400);
  });

  it('rejects an invalid promo instead of silently dropping it', async () => {
    const { app } = await makeApp();
    const token = await asCustomer(app);
    const res = await place(app, token, { promoCode: 'OLDPROMO' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROMO_INVALID');
  });
});

describe('order detail and cancellation', () => {
  it('shows a new order in the account list and detail', async () => {
    const { app } = await makeApp();
    const token = await asCustomer(app);
    const { body } = await place(app, token);
    const list = await request(app).get('/api/account/orders').set('Authorization', `Bearer ${token}`);
    expect(list.body.items[0].number).toBe(body.order.number);
    const detail = await request(app).get(`/api/account/orders/${body.order.number}`).set('Authorization', `Bearer ${token}`);
    expect(detail.body.order.shippingAddress.city).toBe('Quezon City');
  });

  it("hides another customer's order", async () => {
    const { app } = await makeApp();
    const owner = await asCustomer(app);
    const { body } = await place(app, owner);
    const other = (await request(app).post('/api/auth/signup').send({ fullName: 'Other', username: 'other', email: 'o@mail.com', password: 'longenough1' })).body.token;
    const res = await request(app).get(`/api/account/orders/${body.order.number}`).set('Authorization', `Bearer ${other}`);
    expect(res.status).toBe(404);
    const cancel = await request(app).post(`/api/account/orders/${body.order.number}/cancel`).set('Authorization', `Bearer ${other}`);
    expect(cancel.status).toBe(404);
  });

  it('cancels an unpaid order once and puts the stock back', async () => {
    const { app, store } = await makeApp();
    const token = await asCustomer(app);
    const { body } = await place(app, token);
    const res = await request(app).post(`/api/account/orders/${body.order.number}/cancel`).set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.order.status).toBe('cancelled');
    expect(stockOf(store, 'prd-001')).toBe(4);
    const twice = await request(app).post(`/api/account/orders/${body.order.number}/cancel`).set('Authorization', `Bearer ${token}`);
    expect(twice.status).toBe(409);
    expect(stockOf(store, 'prd-001')).toBe(4);
  });

  it('refuses to cancel a shipped order', async () => {
    const { app } = await makeApp();
    const token = await asCustomer(app);
    const res = await request(app).post('/api/account/orders/BH-1002/cancel').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_CANCELLABLE');
  });

  it('counts unpaid orders as pending payments for admins', async () => {
    const { app } = await makeApp();
    await place(app, await asCustomer(app));
    const admin = await login(app, 'demo_admin', 'Admin123!');
    const res = await request(app).get('/api/admin/summary').set('Authorization', `Bearer ${admin}`);
    expect(res.body.pendingPayments).toBe(1);
    expect(res.body.totalOrders).toBe(3);
  });
});

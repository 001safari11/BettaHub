import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const stockOf = (store, id) => store.products.find((p) => p.id === id).stock;

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, admin: await asAdmin(ctx.app), customer: await asCustomer(ctx.app) };
}

async function paidOrder(ctx) {
  const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(ctx.customer));
  await request(ctx.app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(ctx.customer)).send({ outcome: 'paid' });
  return order;
}

const setStatus = (ctx, number, body) => request(ctx.app).patch(`/api/admin/orders/${number}/status`).set(auth(ctx.admin)).send(body);

describe('admin access', () => {
  it('blocks customers and anonymous users from every admin endpoint', async () => {
    const { app, customer } = await setup();
    for (const path of ['/api/admin/orders', '/api/admin/sales', '/api/admin/products', '/api/admin/customers', '/api/admin/payments']) {
      expect((await request(app).get(path)).status).toBe(401);
      expect((await request(app).get(path).set(auth(customer))).status).toBe(403);
    }
    expect((await request(app).post('/api/admin/products').set(auth(customer)).send({})).status).toBe(403);
  });
});

describe('admin sales', () => {
  it('shows each checkout of the month as a receipt and adds up only the paid ones', async () => {
    const ctx = await setup();
    const order = await paidOrder(ctx);
    const unpaid = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const res = await request(ctx.app).get('/api/admin/sales').set(auth(ctx.admin));
    expect(res.status).toBe(200);
    const numbers = res.body.receipts.map((o) => o.number);
    expect(numbers).toEqual(expect.arrayContaining([order.number, unpaid.number]));
    const paid = res.body.receipts.filter((o) => o.paymentStatus === 'paid');
    const lines = paid.flatMap((o) => o.items);
    expect(res.body.totals.pieces).toBe(lines.reduce((n, i) => n + i.quantity, 0));
    expect(res.body.totals.sales).toBe(paid.reduce((n, o) => n + o.total, 0));
    expect(res.body.sold.find((r) => r.productId === order.items[0].productId).quantity).toBeGreaterThanOrEqual(order.items[0].quantity);
    const byMonth = res.body.months.reduce((n, m) => n + m.sales, 0);
    expect(byMonth).toBe(res.body.totals.sales);
    expect(res.body.receipts.every((o) => /^\d{4}-\d{2}$/.test(o.month))).toBe(true);
    expect((await request(ctx.app).get('/api/admin/sales?month=2001-01').set(auth(ctx.admin))).body.receipts).toEqual([]);
    expect((await request(ctx.app).get('/api/admin/sales?month=2026-13').set(auth(ctx.admin))).status).toBe(400);
  });
});

describe('admin orders', () => {
  it('lists orders newest first with the customer, and filters by status and search', async () => {
    const ctx = await setup();
    await placeOrder(ctx.app, ctx.customer);
    const all = await request(ctx.app).get('/api/admin/orders').set(auth(ctx.admin));
    expect(all.body.items.map((o) => o.number)).toEqual(['BH-1003', 'BH-1002', 'BH-1001']);
    expect(all.body.items[0].customer).toEqual({ id: '00000000-0000-4000-8000-000000000001', fullName: 'Demo Customer', email: 'customer@bettahub.test' });
    const shipped = await request(ctx.app).get('/api/admin/orders?status=shipped').set(auth(ctx.admin));
    expect(shipped.body.items.map((o) => o.number)).toEqual(['BH-1002']);
    const found = await request(ctx.app).get('/api/admin/orders?search=jt-000111').set(auth(ctx.admin));
    expect(found.body.items.map((o) => o.number)).toEqual(['BH-1001']);
  });

  it('moves a paid order through shipping with a tracking number', async () => {
    const ctx = await setup();
    const order = await paidOrder(ctx);
    expect((await setStatus(ctx, order.number, { status: 'shipped' })).body.error.fields).toHaveProperty('trackingNumber');
    const shipped = await setStatus(ctx, order.number, { status: 'shipped', trackingNumber: ' JT123456789 ' });
    expect(shipped.status).toBe(200);
    expect(shipped.body.order).toMatchObject({ status: 'shipped', trackingNumber: 'JT123456789' });
    // J&T takes 2–4 days, counted from the moment it shipped.
    const onWay = (await request(ctx.app).get(`/api/account/orders/${order.number}`).set(auth(ctx.customer))).body.order;
    const shippedAt = Date.parse(onWay.statusHistory.at(-1).at);
    expect(onWay.estimatedArrival).toEqual({ from: new Date(shippedAt + 2 * 864e5).toISOString(), to: new Date(shippedAt + 4 * 864e5).toISOString() });
    await setStatus(ctx, order.number, { status: 'out_for_delivery' });
    const done = await setStatus(ctx, order.number, { status: 'delivered' });
    expect(done.body.order.statusHistory.map((h) => h.status)).toEqual(['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered']);
    const seen = await request(ctx.app).get(`/api/account/orders/${order.number}`).set(auth(ctx.customer));
    expect(seen.body.order).toMatchObject({ status: 'delivered', trackingNumber: 'JT123456789', estimatedArrival: null });
  });

  it('records where a shipped parcel is, without changing its status or ship time', async () => {
    const ctx = await setup();
    const order = await paidOrder(ctx);
    const setPlace = (place) => request(ctx.app).post(`/api/admin/orders/${order.number}/location`).set(auth(ctx.admin)).send({ place });
    expect((await setPlace('Cebu City')).status).toBe(409); // not shipped yet
    await setStatus(ctx, order.number, { status: 'shipped', trackingNumber: 'JT1' });
    const before = (await request(ctx.app).get(`/api/account/orders/${order.number}`).set(auth(ctx.customer))).body.order.estimatedArrival;
    expect((await setPlace(' ')).body.error.fields).toHaveProperty('place');
    expect((await request(ctx.app).post(`/api/admin/orders/${order.number}/location`).set(auth(ctx.customer)).send({ place: 'X' })).status).toBe(403);
    const res = await setPlace(' Mandaue City, Cebu ');
    expect(res.status).toBe(200);
    expect(res.body.order.statusHistory.at(-1)).toMatchObject({ status: 'shipped', note: 'Mandaue City, Cebu', reason: 'location' });
    const seen = (await request(ctx.app).get(`/api/account/orders/${order.number}`).set(auth(ctx.customer))).body.order;
    expect(seen).toMatchObject({ status: 'shipped', estimatedArrival: before });
  });

  it('refuses skipped or backward steps and shipping an unpaid order', async () => {
    const ctx = await setup();
    const unpaid = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const res = await setStatus(ctx, unpaid.number, { status: 'shipped', trackingNumber: 'X1' });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'INVALID_TRANSITION', allowed: ['cancelled'] });
    expect((await setStatus(ctx, 'BH-1001', { status: 'shipped', trackingNumber: 'X1' })).status).toBe(409);
  });

  it('marks an order paid by GCash or bank transfer, once, so it can ship', async () => {
    const ctx = await setup();
    const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const markPaid = (body) => request(ctx.app).patch(`/api/admin/orders/${order.number}/paid`).set(auth(ctx.admin)).send(body);
    expect((await request(ctx.app).patch(`/api/admin/orders/${order.number}/paid`).set(auth(ctx.customer)).send({ reference: 'GC123' })).status).toBe(403);
    expect((await markPaid({})).body.error.fields).toHaveProperty('reference');
    const res = await markPaid({ reference: ' 1234 5678 ' });
    expect(res.status).toBe(200);
    expect(res.body.order).toMatchObject({ status: 'processing', paymentStatus: 'paid', paymentReference: '1234 5678', allowedNext: expect.arrayContaining(['shipped']) });
    expect(res.body.order.statusHistory.at(-1).note).toBe('Paid outside the site'); // the reference is kept sealed, not in the history
    expect((await markPaid({ reference: 'again' })).status).toBe(409);
    expect((await setStatus(ctx, order.number, { status: 'shipped', trackingNumber: 'JT1' })).status).toBe(200);
  });

  it('cancels an unpaid order and releases stock', async () => {
    const ctx = await setup();
    const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const res = await setStatus(ctx, order.number, { status: 'cancelled', note: 'Customer asked by phone' });
    expect(res.body.order.status).toBe('cancelled');
    expect(stockOf(ctx.store, 'prd-001')).toBe(4);
  });

  it('cancelling a paid order needs a note and flags the refund as due', async () => {
    const ctx = await setup();
    const order = await paidOrder(ctx);
    expect((await setStatus(ctx, order.number, { status: 'cancelled' })).body.error.fields).toHaveProperty('note');
    const res = await setStatus(ctx, order.number, { status: 'cancelled', note: 'Fish died before shipping' });
    expect(res.body.order).toMatchObject({ status: 'cancelled', paymentStatus: 'refund_due' });
    expect(res.body.order.statusHistory.at(-1)).toMatchObject({ status: 'cancelled', note: 'Fish died before shipping', by: '00000000-0000-4000-8000-000000000002' });
    expect(stockOf(ctx.store, 'prd-001')).toBe(4);
  });

  it('corrects a tracking number after shipping', async () => {
    const ctx = await setup();
    const res = await request(ctx.app).patch('/api/admin/orders/BH-1002/tracking').set(auth(ctx.admin)).send({ trackingNumber: 'LBC-NEW-1' });
    expect(res.body.order.trackingNumber).toBe('LBC-NEW-1');
    const before = await request(ctx.app).patch('/api/admin/orders/BH-1001/tracking').set(auth(ctx.admin)).send({ trackingNumber: 'X' });
    expect(before.status).toBe(409);
  });
});

describe('admin products', () => {
  const newFish = {
    name: 'Nemo Candy Plakat', sku: 'bh-f-020', categoryId: 'cat-bettas', type: 'fish', price: 550, stock: 3,
    description: 'Multicolor nemo candy.', featured: false, bestSeller: false,
    fish: { tail: 'plakat', color: 'Nemo candy', sex: 'male', ageMonths: 4, sizeCm: 5 },
  };

  it('lists every product including inactive ones', async () => {
    const { app, admin } = await setup();
    const res = await request(app).get('/api/admin/products').set(auth(admin));
    expect(res.body.total).toBe(18);
    const inactive = await request(app).get('/api/admin/products?status=inactive').set(auth(admin));
    expect(inactive.body.items.map((p) => p.sku)).toEqual(['BH-S-008']);
  });

  it('creates a product with the next lot number, a unique slug and an uppercase SKU', async () => {
    const { app, admin } = await setup();
    const res = await request(app).post('/api/admin/products').set(auth(admin)).send(newFish);
    expect(res.status).toBe(201);
    expect(res.body.product).toMatchObject({ lot: 19, slug: 'nemo-candy-plakat', sku: 'BH-F-020', status: 'active' });
    expect(res.body.product.art).toEqual(expect.objectContaining({ body: expect.stringMatching(/^#/) }));
    const pub = await request(app).get('/api/products/nemo-candy-plakat');
    expect(pub.status).toBe(200);
    const again = await request(app).post('/api/admin/products').set(auth(admin)).send({ ...newFish, sku: 'BH-F-021' });
    expect(again.body.product.slug).toBe('nemo-candy-plakat-2');
  });

  it('rejects a duplicate SKU, a bad price and fish details missing for a fish', async () => {
    const { app, admin } = await setup();
    const dup = await request(app).post('/api/admin/products').set(auth(admin)).send({ ...newFish, sku: 'BH-F-001' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.fields).toHaveProperty('sku');
    const bad = await request(app).post('/api/admin/products').set(auth(admin)).send({ ...newFish, price: -5, stock: 1.5, fish: undefined });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['fish', 'price', 'stock']);
  });

  it('changes only the fields sent: deactivating keeps description and flags', async () => {
    const { app, admin } = await setup();
    const res = await request(app).patch('/api/admin/products/prd-001').set(auth(admin)).send({ status: 'inactive' });
    expect(res.body.product).toMatchObject({ status: 'inactive', featured: true, bestSeller: true, description: expect.stringMatching(/^A steady, full-finned halfmoon/) });
    const cat = await request(app).patch('/api/admin/categories/cat-bettas').set(auth(admin)).send({ name: 'Single Bettas' });
    expect(cat.body.category.description).toMatch(/^Single male and female bettas/);
  });

  it('edits price and details without touching past orders', async () => {
    const { app, admin } = await setup();
    const res = await request(app).patch('/api/admin/products/prd-006').set(auth(admin)).send({ price: 200, featured: false });
    expect(res.body.product).toMatchObject({ price: 200, featured: false, name: 'Super Red Veiltail' });
    const cust = await asCustomer(app);
    const old = await request(app).get('/api/account/orders/BH-1001').set(auth(cust));
    expect(old.body.order.items[0].unitPrice).toBe(180);
  });

  it('deactivates and reactivates a product', async () => {
    const { app, admin } = await setup();
    await request(app).patch('/api/admin/products/prd-001').set(auth(admin)).send({ status: 'inactive' });
    expect((await request(app).get('/api/products/blue-rim-halfmoon-male')).status).toBe(404);
    await request(app).patch('/api/admin/products/prd-001').set(auth(admin)).send({ status: 'active' });
    expect((await request(app).get('/api/products/blue-rim-halfmoon-male')).status).toBe(200);
  });

  it('adjusts stock with a reason and never below zero', async () => {
    const { app, admin, store } = await setup();
    const add = await request(app).post('/api/admin/products/prd-007/stock').set(auth(admin)).send({ change: 4, reason: 'New spawn graded' });
    expect(add.body.product.stock).toBe(5);
    const neg = await request(app).post('/api/admin/products/prd-007/stock').set(auth(admin)).send({ change: -6, reason: 'Loss' });
    expect(neg.status).toBe(409);
    expect(stockOf(store, 'prd-007')).toBe(5);
    expect(store.stockMovements.at(-1)).toMatchObject({ productId: 'prd-007', change: 4, reason: 'New spawn graded', by: '00000000-0000-4000-8000-000000000002' });
    expect((await request(app).post('/api/admin/products/prd-007/stock').set(auth(admin)).send({ change: 1 })).status).toBe(400);
  });

  it('creates and renames a category, refusing duplicates', async () => {
    const { app, admin } = await setup();
    const created = await request(app).post('/api/admin/categories').set(auth(admin)).send({ name: 'Live Plants', kind: 'supply', description: 'Plants for betta tanks.' });
    expect(created.body.category).toMatchObject({ slug: 'live-plants', name: 'Live Plants' });
    expect((await request(app).post('/api/admin/categories').set(auth(admin)).send({ name: 'live plants', kind: 'supply' })).status).toBe(409);
    const renamed = await request(app).patch(`/api/admin/categories/${created.body.category.id}`).set(auth(admin)).send({ name: 'Aquatic Plants' });
    expect(renamed.body.category).toMatchObject({ name: 'Aquatic Plants', slug: 'live-plants' });
  });
});

describe('admin customers and payments', () => {
  it('lists customers with order counts and paid totals, searchable', async () => {
    const { app, admin } = await setup();
    const res = await request(app).get('/api/admin/customers').set(auth(admin));
    expect(res.body.items).toEqual([expect.objectContaining({ id: '00000000-0000-4000-8000-000000000001', orderCount: 2, totalSpent: 2240 })]);
    expect(res.body.items[0]).not.toHaveProperty('passwordHash');
    expect((await request(app).get('/api/admin/customers?search=nobody').set(auth(admin))).body.items).toHaveLength(0);
  });

  it('lists all payments with order and customer, filterable by status', async () => {
    const ctx = await setup();
    await paidOrder(ctx);
    const res = await request(ctx.app).get('/api/admin/payments?status=paid').set(auth(ctx.admin));
    expect(res.body.items.map((p) => p.orderNumber)).toEqual(['BH-1003', 'BH-1002', 'BH-1001']);
    expect(res.body.items[0].customer.email).toBe('customer@bettahub.test');
  });
});

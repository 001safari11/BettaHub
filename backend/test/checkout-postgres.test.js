import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, asCustomer, placeOrder } from './helpers.js';

const stockInDb = async (db, id) => (await db.query('SELECT stock FROM products WHERE id = $1', [id])).rows[0].stock;

async function setStock(db, stores, id, stock) {
  await db.query('UPDATE products SET stock = $2 WHERE id = $1', [id, stock]);
  for (const s of stores) s.products.find((p) => p.id === id).stock = stock;
}

describe('checkout on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('places an order that survives a restart', async () => {
    const { app } = await makePgApp(db);
    const before = await stockInDb(db, 'prd-001');
    const res = await placeOrder(app, await asCustomer(app));
    expect(res.status).toBe(201);
    expect(await stockInDb(db, 'prd-001')).toBe(before - 2);

    const restarted = (await makePgApp(db)).app;
    const list = await request(restarted).get('/api/account/orders').set('Authorization', `Bearer ${await asCustomer(restarted)}`);
    const saved = list.body.items.find((o) => o.number === res.body.order.number);
    expect(saved).toMatchObject({ status: 'pending', paymentStatus: 'unpaid', total: res.body.order.total });
    expect(saved.items).toEqual(res.body.order.items);
  });

  it('sells the last unit only once across two instances', async () => {
    const [a, b] = await Promise.all([makePgApp(db), makePgApp(db)]);
    await setStock(db, [a.store, b.store], 'prd-001', 1);
    const [ta, tb] = await Promise.all([asCustomer(a.app), asCustomer(b.app)]);
    const one = { items: [{ productId: 'prd-001', quantity: 1 }] };
    const results = await Promise.all([placeOrder(a.app, ta, one), placeOrder(b.app, tb, one)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('STOCK_CHANGED');
    expect(await stockInDb(db, 'prd-001')).toBe(0);
  });

  it('updates memory to the database stock after a sale', async () => {
    const { app, store } = await makePgApp(db);
    await db.query(`UPDATE products SET stock = 3 WHERE id = 'prd-001'`); // another server sold one; this mirror still says 4
    await placeOrder(app, await asCustomer(app), { items: [{ productId: 'prd-001', quantity: 1 }] });
    expect(store.products.find((p) => p.id === 'prd-001').stock).toBe(2);
  });

  it('creates one order when the same checkout reaches two instances', async () => {
    const [a, b] = await Promise.all([makePgApp(db), makePgApp(db)]);
    const [ta, tb] = await Promise.all([asCustomer(a.app), asCustomer(b.app)]);
    const clientRequestId = crypto.randomUUID();
    const results = await Promise.all([placeOrder(a.app, ta, { clientRequestId }), placeOrder(b.app, tb, { clientRequestId })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(results[0].body.order.number).toBe(results[1].body.order.number);
    const { rows } = await db.query('SELECT count(*)::int AS n FROM orders WHERE client_request_id = $1', [clientRequestId]);
    expect(rows[0].n).toBe(1);
  });

  it('leaves memory untouched when the database refuses the order', async () => {
    const { app, store } = await makePgApp(db);
    await setStock(db, [], 'prd-001', 1); // another instance sold the rest; this mirror still says 4
    const mirrored = store.products.find((p) => p.id === 'prd-001').stock;
    const orders = store.orders.length;
    const res = await placeOrder(app, await asCustomer(app), { items: [{ productId: 'prd-001', quantity: 3 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('STOCK_CHANGED');
    expect(store.products.find((p) => p.id === 'prd-001').stock).toBe(mirrored);
    expect(store.orders).toHaveLength(orders);
  });
});

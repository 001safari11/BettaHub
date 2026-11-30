import { describe, it, expect } from 'vitest';
import { expireUnpaidOrders } from '../src/payments/settle.js';
import { createWrites } from '../src/db/writes.js';
import { createTestDb, makePgApp, asCustomer, placeOrder } from './helpers.js';

const DAY = 24 * 3600_000;

describe('unpaid orders', () => {
  it('cancels orders unpaid for 24 hours and puts their fish back on sale, once', async () => {
    const db = await createTestDb();
    const { app, store } = await makePgApp(db);
    const token = await asCustomer(app);
    const stale = (await placeOrder(app, token)).body.order;
    const fresh = (await placeOrder(app, token, { items: [{ productId: 'prd-002', quantity: 1 }] })).body.order;
    const before = (await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock;

    const now = new Date();
    store.orders.find((o) => o.number === stale.number).createdAt = new Date(now - DAY - 60_000).toISOString();
    const told = [];
    const n = await expireUnpaidOrders(store, createWrites(db), (order, event) => told.push([order.number, event]), { maxAgeMs: DAY, now });

    expect(n).toBe(1);
    expect(told).toEqual([[stale.number, 'cancelled']]);
    expect(store.orders.find((o) => o.number === stale.number).status).toBe('cancelled');
    expect(store.orders.find((o) => o.number === fresh.number).status).toBe('pending'); // under a day old
    const { rows } = await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`);
    expect(rows[0].stock).toBe(before + 2); // both fish of the order are back
    expect(store.products.find((p) => p.id === 'prd-001').stock).toBe(rows[0].stock);

    // Running again changes nothing: stock is never put back twice.
    expect(await expireUnpaidOrders(store, createWrites(db), () => {}, { maxAgeMs: DAY, now })).toBe(0);
    expect((await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock).toBe(before + 2);
  });

  it('skips an order another server already cancelled', async () => {
    const db = await createTestDb();
    const { app, store } = await makePgApp(db);
    const order = (await placeOrder(app, await asCustomer(app))).body.order;
    const writes = createWrites(db);
    const mine = store.orders.find((o) => o.number === order.number);
    mine.createdAt = new Date(Date.now() - 2 * DAY).toISOString();
    // Another server's memory still holds the order as pending, unpaid.
    const elsewhere = { ...store, orders: [{ ...mine, statusHistory: [] }] };
    expect(await expireUnpaidOrders(store, writes, () => {}, { maxAgeMs: DAY })).toBe(1);

    // That server's sweep reaches the database second: it refuses, and nothing is logged as an error.
    const stockAfter = (await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock;
    expect(await expireUnpaidOrders(elsewhere, writes, () => {}, { maxAgeMs: DAY })).toBe(0);
    expect((await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock).toBe(stockAfter);
  });
});

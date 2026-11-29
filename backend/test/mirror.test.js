import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, MOCK_DIR, asCustomer } from './helpers.js';
import { createMockStore } from '../src/data/mockStore.js';
import { loadUsers } from '../src/db/users.js';
import { loadStore } from '../src/db/mirror.js';

const iso = (s) => (s == null ? s : new Date(s).toISOString());

/** The mock JSON as the mirror should give it back: UTC times, promoCode always present, lineTotal per item. */
function expected(mock) {
  return {
    categories: mock.categories,
    products: mock.products.map((p) => ({ ...p, createdAt: iso(p.createdAt) })),
    stockMovements: [],
    orders: mock.orders.map((o) => ({
      ...o,
      createdAt: iso(o.createdAt),
      promoCode: o.promoCode ?? null,
      items: o.items.map((i) => ({ ...i, lineTotal: i.unitPrice * i.quantity })),
    })),
    payments: mock.payments.map((p) => ({ ...p, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt), expiresAt: iso(p.expiresAt), paidAt: iso(p.paidAt) })),
    appointments: mock.appointments.map((a) => ({
      ...a, adminNote: a.adminNote ?? null, startsAt: iso(a.startsAt), endsAt: iso(a.endsAt), createdAt: iso(a.createdAt),
      history: a.history.map((h) => ({ ...h, at: iso(h.at) })),
    })),
    appointmentSettings: mock.appointmentSettings,
    refundRequests: mock.refundRequests,
    // Sample reviewers that are not real accounts are stored without one.
    reviews: mock.reviews.map((r) => ({ ...r, userId: UUID.test(r.userId) ? r.userId : null, moderationNote: r.moderationNote ?? null, createdAt: iso(r.createdAt) })),
    contactMessages: [],
  };
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loaded(db, seedDemo = true) {
  const store = createMockStore(MOCK_DIR);
  await loadUsers(db, store, { seedDemo });
  await loadStore(db, store, { seedDemo });
  return store;
}

describe('mirror: catalog, orders and payments from Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('seeds the mock data into an empty database and reads it back unchanged', async () => {
    const store = await loaded(db);
    const want = expected(createMockStore(MOCK_DIR));
    for (const key of Object.keys(want)) expect(store[key], key).toEqual(want[key]);
  });

  it('returns money as numbers', async () => {
    const store = await loaded(db);
    expect(store.orders.find((o) => o.number === 'BH-1001').total).toBe(1480);
    expect(store.products.find((p) => p.id === 'prd-001').price).toBe(450);
    expect(typeof store.payments[0].amount).toBe('number');
  });

  it('does not seed twice', async () => {
    await loaded(db);
    await loaded(db);
    expect((await db.query('SELECT count(*)::int AS n FROM products')).rows[0].n).toBe(18);
  });

  it('seeds once when two instances start at the same time', async () => {
    const [a, b] = await Promise.all([loaded(db), loaded(db)]);
    expect((await db.query('SELECT count(*)::int AS n FROM products')).rows[0].n).toBe(18);
    expect(a.products).toHaveLength(18);
    expect(b.products).toHaveLength(18);
  });

  it('skips sample orders whose account is not in the database', async () => {
    await db.query(`INSERT INTO users (username, email, password_hash, full_name, role) VALUES ('boss', 'boss@shop.ph', 'h', 'Boss', 'admin')`);
    const store = await loaded(db); // users table not empty, so the demo accounts are not added
    expect(store.products).toHaveLength(18);
    expect(store.orders).toEqual([]);
    expect(store.payments).toEqual([]);
  });

  it('does not seed when seedDemo is off', async () => {
    const store = await loaded(db, false);
    expect(store.products).toEqual([]);
    expect(store.orders).toEqual([]);
  });

  it('serves sample orders with numeric totals through the API', async () => {
    const { app } = await makePgApp(db);
    const token = await asCustomer(app);
    const res = await request(app).get('/api/account/orders').set('Authorization', `Bearer ${token}`);
    expect(res.body.items.find((o) => o.number === 'BH-1001').total).toBe(1480);
  });
});

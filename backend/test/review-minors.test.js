import { describe, it, expect } from 'vitest';
import { createPgDb } from '../src/db/pg.js';
import { toOrders } from '../src/db/mirror.js';
import { createWrites } from '../src/db/writes.js';
import { createTestDb, makePgApp, asCustomer, placeOrder } from './helpers.js';

describe('pg transaction failures', () => {
  function fakePool({ rollbackFails }) {
    const client = {
      released: undefined,
      query: async (sql) => {
        if (sql === 'ROLLBACK' && rollbackFails) throw new Error('connection lost');
      },
      release(err) { this.released = err ?? true; },
    };
    return { client, pool: { connect: async () => client, query: async () => ({ rows: [] }), end: async () => {} } };
  }

  it('reports the original error even when ROLLBACK fails, and discards that connection', async () => {
    const { client, pool } = fakePool({ rollbackFails: true });
    const db = createPgDb('postgresql://u:p@localhost/db', { pool });
    await expect(db.transaction(async () => { throw new Error('the real problem'); })).rejects.toThrow('the real problem');
    expect(client.released).toBeInstanceOf(Error); // release(err) tells pg not to reuse the client
  });

  it('returns a healthy connection to the pool after a normal rollback', async () => {
    const { client, pool } = fakePool({ rollbackFails: false });
    const db = createPgDb('postgresql://u:p@localhost/db', { pool });
    await expect(db.transaction(async () => { throw new Error('nope'); })).rejects.toThrow('nope');
    expect(client.released).toBe(true);
  });

  it('rejects a bad DATABASE_URL without printing it (it may be the bare password)', () => {
    let err;
    try { createPgDb('s3cret-Pa55'); } catch (e) { err = e; }
    expect(err.message).toMatch(/not a valid connection string/);
    expect(JSON.stringify({ ...err, message: err.message })).not.toContain('s3cret-Pa55');
  });
});

describe('line totals', () => {
  it('rounds to centavos', () => {
    const [order] = toOrders(
      [{ id: 'o', number: 'BH-1', subtotal: '0.30', discount: '0', shipping_fee: '0', total: '0.30', created_at: new Date() }],
      [{ order_id: 'o', line_no: 1, product_id: 'p', name: 'Food', sku: 'S', unit_price: '0.10', quantity: 3 }],
      [],
    );
    expect(order.items[0].lineTotal).toBe(0.3); // 0.1 * 3 is 0.30000000000000004 in floating point
  });
});

describe('duplicate checkout reaching another server', () => {
  it('updates that server’s stock to the database count', async () => {
    const db = await createTestDb();
    const [a, b] = await Promise.all([makePgApp(db), makePgApp(db)]);
    const clientRequestId = crypto.randomUUID();
    await placeOrder(a.app, await asCustomer(a.app), { clientRequestId });
    const res = await placeOrder(b.app, await asCustomer(b.app), { clientRequestId });
    expect(res.status).toBe(200);
    const { rows } = await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`);
    expect(b.store.products.find((p) => p.id === 'prd-001').stock).toBe(rows[0].stock);
  });
});

describe('unique violations', () => {
  it('only calls a clash on the category name "name taken"', async () => {
    const db = await createTestDb();
    await makePgApp(db); // seeds cat-bettas
    const clash = createWrites(db).insertCategory({ id: 'cat-bettas', name: 'Brand New Name', kind: 'fish' }, 'brand-new-name');
    await expect(clash).rejects.not.toMatchObject({ code: 'CATEGORY_TAKEN' });
    await expect(createWrites(db).insertCategory({ id: 'cat-new', name: 'live bettas', kind: 'fish' }, 'x'))
      .rejects.toMatchObject({ code: 'CATEGORY_TAKEN' });
  });
});

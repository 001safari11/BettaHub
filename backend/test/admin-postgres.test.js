import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createTestDb, makePgApp, asAdmin } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const newFish = (over = {}) => ({
  name: 'Nemo Candy Plakat', sku: 'BH-F-900', categoryId: 'cat-bettas', type: 'fish', price: 650, stock: 2,
  description: 'Test fish', fish: { tail: 'plakat', color: 'Nemo candy', sex: 'male', ageMonths: 4, sizeCm: 0 }, ...over,
});

async function setup(db) {
  const ctx = await makePgApp(db);
  return { ...ctx, admin: await asAdmin(ctx.app) };
}
const product = async (db, id) => (await request((await setup(db)).app).get(`/api/admin/products/${id}`)
  .set(auth(await asAdmin((await setup(db)).app)))).body;

describe('admin catalog on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });

  it('keeps a created product, its edits and its stock history after a restart', async () => {
    const ctx = await setup(db);
    const created = await request(ctx.app).post('/api/admin/products').set(auth(ctx.admin)).send(newFish());
    expect(created.status).toBe(201);
    const id = created.body.product.id;
    await request(ctx.app).patch(`/api/admin/products/${id}`).set(auth(ctx.admin)).send({ price: 700, stock: 5 });
    await request(ctx.app).post(`/api/admin/products/${id}/stock`).set(auth(ctx.admin)).send({ change: -1, reason: 'Died in quarantine' });

    const saved = await product(db, id);
    expect(saved.product).toMatchObject({ price: 700, stock: 4, lot: 19, fish: { sizeCm: 0 } });
    expect(saved.stockMovements.map((m) => [m.change, m.reason])).toEqual([[-1, 'Died in quarantine'], [3, 'Edited in product form'], [2, 'Initial stock']]);
  });

  it('refuses a SKU another server already used, leaving memory alone', async () => {
    const [a, b] = await Promise.all([setup(db), setup(db)]);
    expect((await request(a.app).post('/api/admin/products').set(auth(a.admin)).send(newFish())).status).toBe(201);
    const count = b.store.products.length;
    const res = await request(b.app).post('/api/admin/products').set(auth(b.admin)).send(newFish({ name: 'Other fish' }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SKU_TAKEN');
    expect(b.store.products).toHaveLength(count);
  });

  it('gives products created on two servers their own lot numbers and slugs', async () => {
    const [a, b] = await Promise.all([setup(db), setup(db)]);
    const [ra, rb] = await Promise.all([
      request(a.app).post('/api/admin/products').set(auth(a.admin)).send(newFish()),
      request(b.app).post('/api/admin/products').set(auth(b.admin)).send(newFish({ sku: 'BH-F-901' })),
    ]);
    expect([ra.status, rb.status]).toEqual([201, 201]);
    expect(new Set([ra.body.product.lot, rb.body.product.lot]).size).toBe(2);
    expect(new Set([ra.body.product.slug, rb.body.product.slug]).size).toBe(2);
  });

  it('never takes stock below zero across servers', async () => {
    const [a, b] = await Promise.all([setup(db), setup(db)]);
    await db.query(`UPDATE products SET stock = 1 WHERE id = 'prd-007'`);
    for (const s of [a.store, b.store]) s.products.find((p) => p.id === 'prd-007').stock = 1;
    const results = await Promise.all([a, b].map((c) => request(c.app).post('/api/admin/products/prd-007/stock')
      .set(auth(c.admin)).send({ change: -1, reason: 'Sold at the shop' })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await db.query(`SELECT stock FROM products WHERE id = 'prd-007'`)).rows[0].stock).toBe(0);
  });

  it('does not overwrite stock sold elsewhere when editing other fields', async () => {
    const ctx = await setup(db);
    await db.query(`UPDATE products SET stock = 0 WHERE id = 'prd-001'`); // sold out on another server; this copy says 4
    const res = await request(ctx.app).patch('/api/admin/products/prd-001').set(auth(ctx.admin)).send({ description: 'Typo fixed' });
    expect(res.status).toBe(200);
    expect((await db.query(`SELECT stock, description FROM products WHERE id = 'prd-001'`)).rows[0]).toEqual({ stock: 0, description: 'Typo fixed' });
    expect(ctx.store.products.find((p) => p.id === 'prd-001').stock).toBe(0);
  });

  it('applies an edited stock as a change from what this copy showed', async () => {
    const ctx = await setup(db);
    await db.query(`UPDATE products SET stock = 3 WHERE id = 'prd-001'`); // one sold elsewhere; this copy says 4
    await request(ctx.app).patch('/api/admin/products/prd-001').set(auth(ctx.admin)).send({ stock: 6 }); // admin adds 2
    expect((await db.query(`SELECT stock FROM products WHERE id = 'prd-001'`)).rows[0].stock).toBe(5);
  });

  it('switches a product from fish to supply cleanly', async () => {
    const ctx = await setup(db);
    const res = await request(ctx.app).patch('/api/admin/products/prd-001').set(auth(ctx.admin))
      .send({ type: 'supply', categoryId: 'cat-food', supply: { icon: 'food', unit: 'jar' } });
    expect(res.status).toBe(200);
    expect(res.body.product.fish).toBeUndefined();
    expect((await product(db, 'prd-001')).product).toMatchObject({ type: 'supply', supply: { icon: 'food', unit: 'jar' } });
  });

  it('keeps a created and renamed category, with its slug unchanged', async () => {
    const ctx = await setup(db);
    const created = await request(ctx.app).post('/api/admin/categories').set(auth(ctx.admin)).send({ name: 'Live Plants', kind: 'supply', description: '' });
    expect(created.status).toBe(201);
    const { id, slug } = created.body.category;
    await request(ctx.app).patch(`/api/admin/categories/${id}`).set(auth(ctx.admin)).send({ name: 'Aquarium Plants' });
    const restarted = await setup(db);
    expect(restarted.store.categories.find((c) => c.id === id)).toMatchObject({ name: 'Aquarium Plants', slug });
  });
});

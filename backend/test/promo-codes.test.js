import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makeApp, makePgApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const NEW = { code: 'betta50', type: 'fixed', value: 50, minSubtotal: 300, description: '₱50 off orders of ₱300 or more' };
// prd-001 costs ₱450
const quote = (ctx, promoCode, quantity = 1) => request(ctx.app).post('/api/cart/quote').send({ items: [{ productId: 'prd-001', quantity }], promoCode });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, admin: await asAdmin(ctx.app) };
}
const add = (ctx, body) => request(ctx.app).post('/api/admin/promo-codes').set(auth(ctx.admin)).send(body);
const edit = (ctx, code, body) => request(ctx.app).patch(`/api/admin/promo-codes/${code}`).set(auth(ctx.admin)).send(body);

describe('promo code management', () => {
  it('lists every code, including switched-off ones', async () => {
    const ctx = await setup();
    const res = await request(ctx.app).get('/api/admin/promo-codes').set(auth(ctx.admin));
    expect(res.body.items.map((c) => [c.code, c.active])).toEqual([['WELCOME10', true], ['STARTER100', true], ['OLDPROMO', false]]);
  });

  it('adds a code that customers can use at once, in any case', async () => {
    const ctx = await setup();
    const res = await add(ctx, NEW);
    expect(res.status).toBe(201);
    expect(res.body.promo).toMatchObject({ code: 'BETTA50', active: true });
    const q = await quote(ctx, 'Betta50');
    expect(q.body).toMatchObject({ discount: 50, promo: { code: 'BETTA50' } });
  });

  it('the public list shows only active codes marked for the home page', async () => {
    const ctx = await setup();
    const shown = async () => (await request(ctx.app).get('/api/promo-codes')).body.items.map((c) => c.code);
    expect(await shown()).toEqual(['WELCOME10']);
    await add(ctx, { ...NEW, showOnHome: true });
    await add(ctx, { ...NEW, code: 'SECRET5' }); // not marked: works in the cart, never listed
    await edit(ctx, 'WELCOME10', { active: false });
    expect(await shown()).toEqual(['BETTA50']);
    expect((await request(ctx.app).get('/api/promo-codes')).body.items[0]).not.toHaveProperty('active');
  });

  it('refuses a duplicate code', async () => {
    const ctx = await setup();
    const res = await add(ctx, { ...NEW, code: 'welcome10' });
    expect(res.status).toBe(409);
    expect(res.body.error.fields).toHaveProperty('code');
  });

  it('switching a code off stops it; editing changes the discount', async () => {
    const ctx = await setup();
    expect((await edit(ctx, 'WELCOME10', { active: false })).status).toBe(200);
    expect((await quote(ctx, 'WELCOME10', 2)).body.promoError).toMatch(/not valid/);
    await edit(ctx, 'WELCOME10', { active: true, value: 20 });
    expect((await quote(ctx, 'WELCOME10', 2)).body.discount).toBe(180); // 20% of ₱900
  });

  it('keeps the code itself fixed', async () => {
    const ctx = await setup();
    const res = await edit(ctx, 'STARTER100', { code: 'RENAMED', description: 'Still ₱100 off' });
    expect(res.body.promo).toMatchObject({ code: 'STARTER100', description: 'Still ₱100 off' });
  });

  it('validates the code, the amounts and percent over 100', async () => {
    const ctx = await setup();
    const bad = await add(ctx, { code: 'a b', type: 'percent', value: 0, minSubtotal: -1, description: '' });
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['code', 'description', 'minSubtotal', 'value']);
    expect((await add(ctx, { ...NEW, type: 'percent', value: 150 })).body.error.fields).toHaveProperty('value');
    // An edit is checked against the code's saved type too.
    expect((await edit(ctx, 'WELCOME10', { value: 150 })).body.error.fields).toHaveProperty('value');
  });

  it('is for admins only, and 404s for an unknown code', async () => {
    const ctx = await setup();
    const customer = await asCustomer(ctx.app);
    expect((await request(ctx.app).get('/api/admin/promo-codes').set(auth(customer))).status).toBe(403);
    expect((await edit(ctx, 'NOPE', { active: false })).status).toBe(404);
  });
});

describe('promo codes on Postgres', () => {
  it('keeps new and edited codes after a restart', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    await request(a.app).post('/api/admin/promo-codes').set(auth(admin)).send(NEW);
    await request(a.app).patch('/api/admin/promo-codes/WELCOME10').set(auth(admin)).send({ active: false });
    const b = await makePgApp(db);
    const items = (await request(b.app).get('/api/admin/promo-codes').set(auth(await asAdmin(b.app)))).body.items;
    expect(items.map((c) => [c.code, c.active])).toEqual([['WELCOME10', false], ['STARTER100', true], ['OLDPROMO', false], ['BETTA50', true]]);
  });
});

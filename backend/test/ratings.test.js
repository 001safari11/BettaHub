import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}
const rateShop = (ctx, number, body, token = ctx.customer) => request(ctx.app).post(`/api/account/orders/${number}/rating`).set(auth(token))
  .send({ rating: 5, body: 'Fast reply, the fish arrived healthy and well packed.', ...body });

describe('shop ratings', () => {
  it('lets the buyer rate a delivered order once, and shows it on the order', async () => {
    const ctx = await setup();
    const res = await rateShop(ctx, 'BH-1001', { rating: 4 });
    expect(res.status).toBe(201);
    expect(res.body.rating).toMatchObject({ rating: 4 });
    const order = await request(ctx.app).get('/api/account/orders/BH-1001').set(auth(ctx.customer));
    expect(order.body.order.shopRating).toMatchObject({ rating: 4 });
    const twice = await rateShop(ctx, 'BH-1001');
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('ALREADY_RATED');
  });

  it('waits until the order is delivered, and only for its own buyer', async () => {
    const ctx = await setup();
    const shipped = await rateShop(ctx, 'BH-1002');
    expect(shipped.status).toBe(409);
    expect(shipped.body.error.code).toBe('NOT_DELIVERED');
    expect((await rateShop(ctx, 'BH-1001', {}, ctx.admin)).status).toBe(403);
    expect((await request(ctx.app).post('/api/account/orders/BH-1001/rating').send({ rating: 5 })).status).toBe(401);
  });

  it('accepts a rating without a comment, but not out-of-range stars', async () => {
    const ctx = await setup();
    expect((await rateShop(ctx, 'BH-1001', { rating: 0 })).status).toBe(400);
    expect((await rateShop(ctx, 'BH-1001', { body: undefined, rating: 3 })).status).toBe(201);
  });

  it('shows a good shop rating with a comment among the home page reviews', async () => {
    const ctx = await setup();
    await rateShop(ctx, 'BH-1001', { rating: 5 });
    const res = await request(ctx.app).get('/api/testimonials');
    expect(res.body.sample).toBe(false);
    expect(res.body.items[0]).toMatchObject({ role: 'Rated the shop', name: 'Demo C.', rating: 5, productSlug: null });
  });
});

describe('website ratings', () => {
  it('lets anyone rate the website, and admins see the averages', async () => {
    const ctx = await setup();
    expect((await request(ctx.app).post('/api/site-rating').send({ rating: 5, body: 'Easy to use' })).status).toBe(201);
    expect((await request(ctx.app).post('/api/site-rating').send({ rating: 4 })).status).toBe(201);
    expect((await request(ctx.app).post('/api/site-rating').send({ rating: 9 })).status).toBe(400);
    await rateShop(ctx, 'BH-1001', { rating: 3 });

    const res = await request(ctx.app).get('/api/admin/ratings').set(auth(ctx.admin));
    expect(res.status).toBe(200);
    expect(res.body.summary).toEqual({ shop: { count: 1, average: 3 }, site: { count: 2, average: 4.5 } });
    expect(res.body.items.find((r) => r.kind === 'shop')).toMatchObject({ orderNumber: 'BH-1001', authorName: 'Demo C.' });
    expect(res.body.items.some((r) => 'userId' in r || 'orderId' in r)).toBe(false);
  });

  it('lets admins hide a rating, which then leaves the averages', async () => {
    const ctx = await setup();
    await request(ctx.app).post('/api/site-rating').send({ rating: 1 });
    const list = await request(ctx.app).get('/api/admin/ratings?kind=site').set(auth(ctx.admin));
    const hide = await request(ctx.app).patch(`/api/admin/ratings/${list.body.items[0].id}`).set(auth(ctx.admin)).send({ status: 'hidden' });
    expect(hide.status).toBe(200);
    const after = await request(ctx.app).get('/api/admin/ratings').set(auth(ctx.admin));
    expect(after.body.summary.site).toEqual({ count: 0, average: null });
    expect((await request(ctx.app).get('/api/admin/ratings').set(auth(ctx.customer))).status).toBe(403);
  });
});

describe('ratings on Postgres', () => {
  it('keeps shop and website ratings and a hidden status after a restart, and one shop rating per order across servers', async () => {
    const { createTestDb, makePgApp } = await import('./helpers.js');
    const db = await createTestDb();
    const server = async () => { const ctx = await makePgApp(db); return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) }; };
    const [a, b] = await Promise.all([server(), server()]);
    const both = await Promise.all([rateShop(a, 'BH-1001', { rating: 5 }), rateShop(b, 'BH-1001', { rating: 2 })]); // each server only knows its own
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    await request(a.app).post('/api/site-rating').send({ rating: 4, body: 'Nice site' });
    const site = (await request(a.app).get('/api/admin/ratings?kind=site').set(auth(a.admin))).body.items[0];
    await request(a.app).patch(`/api/admin/ratings/${site.id}`).set(auth(a.admin)).send({ status: 'hidden' });

    const c = await server();
    const res = await request(c.app).get('/api/admin/ratings').set(auth(c.admin));
    expect(res.body.items.map((r) => [r.kind, r.status]).sort()).toEqual([['shop', 'approved'], ['site', 'hidden']]);
    expect(res.body.summary.site.count).toBe(0);
    const order = await request(c.app).get('/api/account/orders/BH-1001').set(auth(c.customer));
    expect(order.body.order.shopRating).not.toBeNull();
  });
});

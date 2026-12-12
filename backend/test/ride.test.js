import { describe, it, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function shippedOrder() {
  const ctx = await makeApp();
  const admin = await asAdmin(ctx.app), customer = await asCustomer(ctx.app);
  const order = (await placeOrder(ctx.app, customer)).body.order;
  await request(ctx.app).patch(`/api/admin/orders/${order.number}/paid`).set(auth(admin)).send({ reference: 'GC1' });
  const link = (number) => request(ctx.app).post(`/api/admin/orders/${number}/ride-link`).set(auth(admin));
  return { ...ctx, admin, customer, order, link };
}

afterEach(() => vi.useRealTimers());

describe('live rider tracking', () => {
  it('only the admin makes a rider link, and only once the order has shipped', async () => {
    const ctx = await shippedOrder();
    expect((await request(ctx.app).post(`/api/admin/orders/${ctx.order.number}/ride-link`).set(auth(ctx.customer))).status).toBe(403);
    expect((await ctx.link(ctx.order.number)).status).toBe(409);
    await request(ctx.app).patch(`/api/admin/orders/${ctx.order.number}/status`).set(auth(ctx.admin)).send({ status: 'shipped', trackingNumber: 'RIDER1' });
    expect((await ctx.link(ctx.order.number)).body.token).toEqual(expect.any(String));
  });

  it("shows the rider's position to the buyer while it is fresh, and stops once delivered", async () => {
    const ctx = await shippedOrder();
    const { number } = ctx.order;
    const setStatus = (status, extra) => request(ctx.app).patch(`/api/admin/orders/${number}/status`).set(auth(ctx.admin)).send({ status, ...extra });
    await setStatus('shipped', { trackingNumber: 'RIDER1' });
    const { token } = (await ctx.link(number)).body;
    const seen = async () => (await request(ctx.app).get(`/api/account/orders/${number}`).set(auth(ctx.customer))).body.order;

    expect((await request(ctx.app).get(`/api/ride/${token}`)).body.order).toMatchObject({ number, status: 'shipped', live: null });
    expect((await request(ctx.app).post(`/api/ride/${token}/position`).send({ lat: 200, lon: 0 })).status).toBe(400);
    expect((await request(ctx.app).post(`/api/ride/${token}/position`).send({ lat: 14.6, lon: 121.04, accuracy: 12 })).status).toBe(200);
    expect((await seen()).live).toMatchObject({ lat: 14.6, lon: 121.04, accuracy: 12 });

    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 11 * 60 * 1000);
    expect((await seen()).live).toBeNull(); // the rider went quiet
    vi.useRealTimers();

    await request(ctx.app).post(`/api/ride/${token}/position`).send({ lat: 14.61, lon: 121.05 });
    await setStatus('out_for_delivery');
    await setStatus('delivered');
    expect((await seen()).live).toBeNull();
    expect((await request(ctx.app).post(`/api/ride/${token}/position`).send({ lat: 14.6, lon: 121 })).status).toBe(409);
    // The link outlives the delivery; the buyer's address must not.
    expect((await request(ctx.app).get(`/api/ride/${token}`)).body.order).toMatchObject({ status: 'delivered', shippingAddress: null });
  });

  it('refuses a forged link, and a login token is not a rider link', async () => {
    const ctx = await shippedOrder();
    expect((await request(ctx.app).get('/api/ride/not-a-token')).status).toBe(401);
    expect((await request(ctx.app).get(`/api/ride/${ctx.customer}`)).status).toBe(401);
  });
});

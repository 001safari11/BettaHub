import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makeApp, makePgApp, placeOrder } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, admin: await asAdmin(ctx.app), customer: await asCustomer(ctx.app) };
}
const edit = (ctx, id, body) => request(ctx.app).patch(`/api/admin/shipping-methods/${id}`).set(auth(ctx.admin)).send(body);

describe('shipping management', () => {
  it('lists every courier for admins, including inactive ones', async () => {
    const ctx = await setup();
    await edit(ctx, 'ship-lbc', { active: false });
    const res = await request(ctx.app).get('/api/admin/shipping-methods').set(auth(ctx.admin));
    expect(res.body.items.map((m) => [m.id, m.active])).toEqual([['ship-lalamove', true], ['ship-jnt', true], ['ship-lbc', false]]);
    expect((await request(ctx.app).get('/api/shipping-methods')).body.items.map((m) => m.id)).toEqual(['ship-lalamove', 'ship-jnt']);
  });

  it('changes a fee for new orders only', async () => {
    const ctx = await setup();
    const before = (await placeOrder(ctx.app, ctx.customer)).body.order;
    const res = await edit(ctx, 'ship-jnt', { fee: 175, etaText: '3–5 days' });
    expect(res.status).toBe(200);
    expect(res.body.method).toMatchObject({ fee: 175, etaText: '3–5 days' });
    const after = (await placeOrder(ctx.app, ctx.customer)).body.order;
    expect(after.shippingFee).toBe(175);
    const old = await request(ctx.app).get(`/api/account/orders/${before.number}`).set(auth(ctx.customer));
    expect(old.body.order.shippingFee).toBe(150);
  });

  it('keeps at least one courier active', async () => {
    const ctx = await setup();
    await edit(ctx, 'ship-lalamove', { active: false });
    await edit(ctx, 'ship-lbc', { active: false });
    const res = await edit(ctx, 'ship-jnt', { active: false });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LAST_COURIER');
  });

  it('validates fee and tracking link', async () => {
    const ctx = await setup();
    const res = await edit(ctx, 'ship-jnt', { fee: -1, trackingUrlTemplate: 'http://track.example/{tracking}' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['fee', 'trackingUrlTemplate']);
    const noSlot = await edit(ctx, 'ship-jnt', { trackingUrlTemplate: 'https://track.example/' });
    expect(noSlot.body.error.fields).toHaveProperty('trackingUrlTemplate');
  });

  it('gives the customer a tracking link once the courier has one', async () => {
    const ctx = await setup();
    await edit(ctx, 'ship-lbc', { trackingUrlTemplate: 'https://track.example/lbc?no={tracking}' });
    const res = await request(ctx.app).get('/api/account/orders/BH-1002').set(auth(ctx.customer));
    expect(res.body.order.shippingMethod.trackingUrl).toBe('https://track.example/lbc?no=SAMPLE-LBC-000222');
    await edit(ctx, 'ship-lbc', { trackingUrlTemplate: '' }); // cleared
    const cleared = await request(ctx.app).get('/api/account/orders/BH-1002').set(auth(ctx.customer));
    expect(cleared.body.order.shippingMethod.trackingUrl).toBeNull();
  });

  it('is for admins only, and 404s for an unknown courier', async () => {
    const ctx = await setup();
    expect((await request(ctx.app).get('/api/admin/shipping-methods').set(auth(ctx.customer))).status).toBe(403);
    expect((await edit(ctx, 'ship-nope', { fee: 100 })).status).toBe(404);
  });
});

describe('shipping management on Postgres', () => {
  it('keeps courier changes after a restart', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    await request(a.app).patch('/api/admin/shipping-methods/ship-jnt').set(auth(admin)).send({ fee: 199, active: false });
    const b = await makePgApp(db);
    const items = (await request(b.app).get('/api/admin/shipping-methods').set(auth(await asAdmin(b.app)))).body.items;
    expect(items.find((m) => m.id === 'ship-jnt')).toMatchObject({ fee: 199, active: false });
  });
});

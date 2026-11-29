import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

const quote = (app, body) => request(app).post('/api/cart/quote').send(body);

describe('cart quote', () => {
  it('computes subtotal, shipping and total on the server', async () => {
    const { app } = await makeApp();
    const res = await quote(app, {
      items: [{ productId: 'prd-001', quantity: 2 }, { productId: 'prd-013', quantity: 1 }],
      shippingMethodId: 'ship-jnt',
    });
    expect(res.status).toBe(200);
    expect(res.body.subtotal).toBe(1020);
    expect(res.body.shippingFee).toBe(150);
    expect(res.body.total).toBe(1170);
    expect(res.body.canCheckout).toBe(true);
  });

  it('ignores a client-sent price', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-007', quantity: 1, price: 1 }] });
    expect(res.body.lines[0].unitPrice).toBe(900);
  });

  it('flags quantity above stock and blocks checkout', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-007', quantity: 2 }], shippingMethodId: 'ship-lbc' });
    expect(res.body.issues).toEqual([
      expect.objectContaining({ productId: 'prd-007', code: 'INSUFFICIENT_STOCK', available: 1 }),
    ]);
    expect(res.body.canCheckout).toBe(false);
  });

  it('flags sold-out and inactive products', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-008', quantity: 1 }, { productId: 'prd-018', quantity: 1 }] });
    expect(res.body.issues.map((i) => i.code)).toEqual(['OUT_OF_STOCK', 'UNAVAILABLE']);
  });

  it('applies a percent promo when the minimum is met', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-001', quantity: 2 }], promoCode: 'welcome10' });
    expect(res.body.discount).toBe(90);
    expect(res.body.promo.code).toBe('WELCOME10');
    expect(res.body.total).toBe(810);
  });

  it('explains a promo below its minimum', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-013', quantity: 1 }], promoCode: 'WELCOME10' });
    expect(res.body.discount).toBe(0);
    expect(res.body.promoError).toMatch(/₱500/);
  });

  it('rejects an inactive promo', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-001', quantity: 1 }], promoCode: 'OLDPROMO' });
    expect(res.body.promoError).toMatch(/not valid/);
  });

  it('requires a shipping method before checkout', async () => {
    const { app } = await makeApp();
    const res = await quote(app, { items: [{ productId: 'prd-001', quantity: 1 }] });
    expect(res.body.shippingFee).toBe(0);
    expect(res.body.canCheckout).toBe(false);
  });

  it('rejects zero or fractional quantities', async () => {
    const { app } = await makeApp();
    expect((await quote(app, { items: [{ productId: 'prd-001', quantity: 0 }] })).status).toBe(400);
    expect((await quote(app, { items: [{ productId: 'prd-001', quantity: 1.5 }] })).status).toBe(400);
  });
});

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

describe('catalog API', () => {
  it('reports health', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    const dataSource = process.env.TEST_DB === 'pglite' ? 'postgres (accounts, catalog, orders, payments) + mock' : 'mock';
    expect(res.body).toEqual({ status: 'ok', dataSource, payments: 'demo', mail: 'demo' });
  });

  it('lists only active products', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products?limit=48');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(17);
    expect(res.body.items.find((p) => p.slug === 'mini-heater-25w')).toBeUndefined();
  });

  it('lists sold-out lots last, whatever the sort', async () => {
    const { app, store } = await makeApp();
    const first = store.products.find((p) => p.status === 'active' && p.lot === Math.min(...store.products.filter((q) => q.status === 'active').map((q) => q.lot)));
    first.stock = 0;
    for (const sort of ['lot', 'price-asc', 'newest']) {
      const items = (await request(app).get(`/api/products?limit=48&sort=${sort}`)).body.items;
      const soldOutAt = items.findIndex((p) => p.stock === 0);
      expect(items.slice(soldOutAt).every((p) => p.stock === 0)).toBe(true);
      expect(items.at(-1).stock).toBe(0);
    }
  });

  it('filters by category slug and searches name and color', async () => {
    const { app } = await makeApp();
    const byCat = await request(app).get('/api/products?category=breeding-pairs');
    expect(byCat.body.items.map((p) => p.sku).sort()).toEqual(['BH-P-001', 'BH-P-002']);
    const care = await request(app).get('/api/products?category=food,water-care');
    expect(care.body.total).toBe(4); // two each
    expect(new Set(care.body.items.map((p) => p.category.slug))).toEqual(new Set(['food', 'water-care']));
    const bySearch = await request(app).get('/api/products?search=SAMURAI');
    expect(bySearch.body.total).toBe(2);
    const sold = await request(app).get('/api/products?inStock=false&limit=48');
    expect(sold.body.total).toBeGreaterThan(0);
    expect(sold.body.items.every((p) => !p.inStock)).toBe(true);
  });

  it('filters by tail type and in-stock', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products?tail=doubletail&inStock=true');
    expect(res.body.total).toBe(0);
  });

  it('sorts by price ascending and paginates', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products?sort=price-asc&limit=3&page=1');
    expect(res.body.items.map((p) => p.price)).toEqual([80, 120, 150]);
    expect(res.body.limit).toBe(3);
  });

  it('rejects an unknown sort with a validation error', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products?sort=random');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
  });

  it('returns product detail with approved reviews and rating', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products/blue-rim-halfmoon-male');
    expect(res.status).toBe(200);
    expect(res.body.product.category.slug).toBe('live-bettas');
    expect(res.body.product.rating).toEqual({ average: 4.5, count: 2 });
    expect(res.body.reviews).toHaveLength(2);
  });

  it('hides moderated reviews', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/products/black-samurai-plakat-male');
    expect(res.body.reviews).toHaveLength(0);
    expect(res.body.product.rating).toEqual({ average: null, count: 0 });
  });

  it('404s for an inactive or missing product', async () => {
    const { app } = await makeApp();
    expect((await request(app).get('/api/products/mini-heater-25w')).status).toBe(404);
    const res = await request(app).get('/api/products/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('lists categories with active product counts', async () => {
    const { app } = await makeApp();
    const res = await request(app).get('/api/categories');
    const gear = res.body.items.find((c) => c.slug === 'accessories');
    expect(gear.productCount).toBe(1);
  });
});

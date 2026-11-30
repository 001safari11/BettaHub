import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makeApp, makePgApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
// Smallest headers the server recognises, padded like a real file.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

const upload = (app, token, id, bytes, type = 'image/jpeg') =>
  request(app).put(`/api/admin/products/${id}/photo`).set(auth(token)).set('Content-Type', type).send(bytes);
const listed = async (app, id) => (await request(app).get('/api/products?limit=48')).body.items.find((p) => p.id === id);

describe('product photos', () => {
  it('uploads a photo that the shop, cart and admin form all show', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    expect((await listed(app, 'prd-001')).photo).toBeNull();

    const res = await upload(app, admin, 'prd-001', JPEG);
    expect(res.status).toBe(200);
    expect(res.body.photo).toMatch(/^\/api\/products\/prd-001\/photo\?v=\d+$/);
    expect((await listed(app, 'prd-001')).photo).toBe(res.body.photo);
    const quote = await request(app).post('/api/cart/quote').send({ items: [{ productId: 'prd-001', quantity: 1 }] });
    expect(quote.body.lines[0].photo).toBe(res.body.photo);
    expect((await request(app).get('/api/admin/products/prd-001').set(auth(admin))).body.product.photo).toBe(res.body.photo);

    const img = await request(app).get(res.body.photo);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(img.body, JPEG)).toBe(0);
  });

  it('goes by the bytes, not the Content-Type header', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    await upload(app, admin, 'prd-001', PNG, 'image/jpeg');
    expect((await request(app).get('/api/products/prd-001/photo')).headers['content-type']).toBe('image/png');
    const html = await upload(app, admin, 'prd-001', Buffer.from('<svg onload="alert(1)"></svg>'), 'image/svg+xml');
    expect(html.status).toBe(400);
    expect(html.body.error.code).toBe('BAD_IMAGE');
  });

  it('refuses files over 1 MB', async () => {
    const { app } = await makeApp();
    const res = await upload(app, await asAdmin(app), 'prd-001', Buffer.concat([JPEG, Buffer.alloc(1024 * 1024)]));
    expect(res.status).toBe(413);
  });

  it('removes a photo, and the shop falls back to the drawing', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    await upload(app, admin, 'prd-001', JPEG);
    expect((await request(app).delete('/api/admin/products/prd-001/photo').set(auth(admin))).status).toBe(204);
    expect((await listed(app, 'prd-001')).photo).toBeNull();
    expect((await request(app).get('/api/products/prd-001/photo')).status).toBe(404);
  });

  it('is for admins only, and 404s for an unknown product', async () => {
    const { app } = await makeApp();
    expect((await upload(app, await asCustomer(app), 'prd-001', JPEG)).status).toBe(403);
    expect((await upload(app, await asAdmin(app), 'prd-nope', JPEG)).status).toBe(404);
  });
});

describe('product photos on Postgres', () => {
  it('keeps the photo after a restart, and keeps it when the product is edited', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    const { photo } = (await upload(a.app, admin, 'prd-001', JPEG)).body;
    await request(a.app).patch('/api/admin/products/prd-001').set(auth(admin)).send({ price: 500 });
    const b = await makePgApp(db);
    expect((await listed(b.app, 'prd-001')).photo).toBe(photo);
    const img = await request(b.app).get(photo);
    expect(Buffer.compare(img.body, JPEG)).toBe(0);
  });
});

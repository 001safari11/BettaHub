import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makeApp, makePgApp } from './helpers.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
// Smallest headers the server recognises, padded like a real file.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 7)]);
const JPEG2 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), Buffer.alloc(200, 9)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 1)]);

const upload = (app, token, id, slot, bytes, type = 'image/jpeg') =>
  request(app).put(`/api/admin/products/${id}/photos/${slot}`).set(auth(token)).set('Content-Type', type).send(bytes);
const remove = (app, token, id, slot) => request(app).delete(`/api/admin/products/${id}/photos/${slot}`).set(auth(token));
const listed = async (app, id) => (await request(app).get('/api/products?limit=48')).body.items.find((p) => p.id === id);

describe('product photos', () => {
  it('uploads a photo that the shop, cart and admin form all show', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    expect(await listed(app, 'prd-001')).toMatchObject({ photo: null, photos: [] });

    const res = await upload(app, admin, 'prd-001', 0, JPEG);
    expect(res.status).toBe(200);
    const url = res.body.photos[0];
    expect(url).toMatch(/^\/api\/products\/prd-001\/photos\/0\?v=\d+$/);
    expect(res.body.photos.slice(1)).toEqual([null, null, null]);
    expect(await listed(app, 'prd-001')).toMatchObject({ photo: url, photos: [url] });
    const quote = await request(app).post('/api/cart/quote').send({ items: [{ productId: 'prd-001', quantity: 1 }] });
    expect(quote.body.lines[0].photo).toBe(url);
    expect((await request(app).get('/api/admin/products/prd-001').set(auth(admin))).body.product.photos[0]).toBe(url);

    const img = await request(app).get(url);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(Buffer.compare(img.body, JPEG)).toBe(0);
  });

  it('keeps up to four photos in their slots; the lowest filled slot is the main photo', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    await upload(app, admin, 'prd-001', 2, JPEG2);
    await upload(app, admin, 'prd-001', 1, PNG);
    let p = await listed(app, 'prd-001');
    expect(p.photos.map((u) => u.match(/photos\/(\d)/)[1])).toEqual(['1', '2']);
    expect(p.photo).toBe(p.photos[0]);

    await upload(app, admin, 'prd-001', 0, JPEG); // a new main photo
    expect((await listed(app, 'prd-001')).photo).toMatch(/photos\/0\?/);
    const replaced = await upload(app, admin, 'prd-001', 2, JPEG); // replacing keeps one photo per slot
    expect(replaced.body.photos.filter(Boolean)).toHaveLength(3);

    expect((await upload(app, admin, 'prd-001', 4, JPEG)).status).toBe(404);
    expect((await upload(app, admin, 'prd-001', 'x', JPEG)).status).toBe(404);
  });

  it('goes by the bytes, not the Content-Type header', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    await upload(app, admin, 'prd-001', 0, PNG, 'image/jpeg');
    expect((await request(app).get('/api/products/prd-001/photos/0')).headers['content-type']).toBe('image/png');
    const svg = await upload(app, admin, 'prd-001', 0, Buffer.from('<svg onload="alert(1)"></svg>'), 'image/svg+xml');
    expect(svg.status).toBe(400);
    expect(svg.body.error.code).toBe('BAD_IMAGE');
  });

  it('keeps an animated GIF, marked &gif so the shop shows it as it moves, but not as a QR code', async () => {
    const db = await createTestDb();
    const { app } = await makePgApp(db);
    const admin = await asAdmin(app);
    const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(200, 3)]);
    const res = await upload(app, admin, 'prd-001', 0, GIF, 'image/gif');
    expect(res.status).toBe(200);
    expect(res.body.photos[0]).toMatch(/^\/api\/products\/prd-001\/photos\/0\?v=\d+&gif$/);
    expect((await listed((await makePgApp(db)).app, 'prd-001')).photo).toBe(res.body.photos[0]); // saved in Postgres
    expect((await request(app).get(res.body.photos[0])).headers['content-type']).toBe('image/gif');
    const qr = await request(app).put('/api/admin/qr-codes/0?label=GCash').set(auth(admin)).set('Content-Type', 'image/gif').send(GIF);
    expect(qr.status).toBe(400);
  });

  it('refuses files over 4 MB', async () => {
    const { app } = await makeApp();
    const res = await upload(app, await asAdmin(app), 'prd-001', 0, Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024)]));
    expect(res.status).toBe(413);
  });

  it('removes one photo at a time, and the shop falls back to the drawing after the last', async () => {
    const { app } = await makeApp();
    const admin = await asAdmin(app);
    await upload(app, admin, 'prd-001', 0, JPEG);
    await upload(app, admin, 'prd-001', 3, JPEG2);
    const after = await remove(app, admin, 'prd-001', 0);
    expect(after.body.photos).toEqual([null, null, null, expect.stringMatching(/photos\/3\?/)]);
    expect((await listed(app, 'prd-001')).photo).toMatch(/photos\/3\?/); // slot 3 is now the main photo
    await remove(app, admin, 'prd-001', 3);
    expect(await listed(app, 'prd-001')).toMatchObject({ photo: null, photos: [] });
    expect((await request(app).get('/api/products/prd-001/photos/3')).status).toBe(404);
  });

  it('is for admins only, and 404s for an unknown product', async () => {
    const { app } = await makeApp();
    expect((await upload(app, await asCustomer(app), 'prd-001', 0, JPEG)).status).toBe(403);
    expect((await upload(app, await asAdmin(app), 'prd-nope', 0, JPEG)).status).toBe(404);
  });
});

describe('product photos on Postgres', () => {
  it('keeps every slot after a restart, and keeps them when the product is edited', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    await upload(a.app, admin, 'prd-001', 0, JPEG);
    const { photos } = (await upload(a.app, admin, 'prd-001', 2, JPEG2)).body;
    await request(a.app).patch('/api/admin/products/prd-001').set(auth(admin)).send({ price: 500 });
    const b = await makePgApp(db);
    const p = await listed(b.app, 'prd-001');
    expect(p.photos).toEqual([photos[0], photos[2]]);
    expect(Buffer.compare((await request(b.app).get(photos[2])).body, JPEG2)).toBe(0);
  });
});

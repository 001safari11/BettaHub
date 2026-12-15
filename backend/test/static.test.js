import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { asAdmin, makeApp } from './helpers.js';

// A stand-in for frontend/dist: the real build is not needed to test how it is served.
let dist;
beforeAll(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'bettahub-dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html><head>\n<meta name="description" content="Generic" />\n<title>BettaHub</title>\n</head><body><div id="root"></div></body></html>');
  fs.writeFileSync(path.join(dist, 'assets', 'app-abc123.js'), 'console.log(1)');
});

const app = async () => (await makeApp({ config: { staticDir: dist } })).app;

describe('serving the built frontend from the API', () => {
  it('serves the home page and built assets', async () => {
    const a = await app();
    const home = await request(a).get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('<div id="root">');
    const js = await request(a).get('/assets/app-abc123.js');
    expect(js.status).toBe(200);
    expect(js.headers['cache-control']).toMatch(/immutable/); // hashed file names never change
  });

  it('answers page addresses with the app, so links and reloads work', async () => {
    const a = await app();
    for (const page of ['/shop/blue-rim-halfmoon-male', '/account/orders/BH-1001', '/admin/shipping']) {
      const res = await request(a).get(page).set('Accept', 'text/html');
      expect(res.status, page).toBe(200);
      expect(res.text).toContain('<div id="root">');
      expect(res.headers['cache-control']).toBe('no-cache'); // always pick up a new deploy
    }
  });

  it('still answers unknown API paths and missing files with a 404', async () => {
    const a = await app();
    const api = await request(a).get('/api/nope');
    expect(api.status).toBe(404);
    expect(api.body.error.code).toBe('NOT_FOUND');
    expect((await request(a).get('/assets/missing.js')).status).toBe(404);
  });

  it('keeps the API working alongside', async () => {
    const res = await request(await app()).get('/api/health');
    expect(res.body.status).toBe('ok');
  });
});

describe('link previews (Facebook, Messenger)', () => {
  const head = (html) => html.slice(0, html.indexOf('</head>'));
  const meta = (html, prop) => head(html).match(new RegExp(`property="${prop}" content="([^"]*)"`))?.[1];
  const page = async (a, url) => (await request(a).get(url).set('Accept', 'text/html')).text;

  it("gives a shared lot its own title, price and description, with one title and description in the page", async () => {
    const html = await page(await app(), '/shop/blue-rim-halfmoon-male');
    expect(meta(html, 'og:title')).toBe('Blue Rim Halfmoon · Lot 001 · BettaHub');
    expect(meta(html, 'og:description')).toMatch(/^₱450 · Halfmoon · Male\. A steady, full-finned halfmoon/);
    expect(meta(html, 'og:url')).toBe('http://localhost:5173/shop/blue-rim-halfmoon-male');
    expect(meta(html, 'og:image')).toBeUndefined(); // no photo yet
    expect(head(html).match(/<title>/g)).toHaveLength(1);
    expect(head(html).match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('<div id="root">');
  });

  it('gives the main pages their own search title, description and one canonical address', async () => {
    const a = await app();
    const home = await page(a, '/');
    expect(meta(home, 'og:title')).toBe('BettaHub — Live betta fish for sale in the Philippines');
    expect(meta(home, 'og:description')).toMatch(/GCash.*cash on delivery.*nationwide/);
    expect(head(home)).toContain('<link rel="canonical" href="http://localhost:5173/" />');
    const ship = await page(a, '/policies/shipping?utm_source=fb');
    expect(meta(ship, 'og:title')).toBe('Shipping information · BettaHub');
    expect(head(ship)).toContain('<link rel="canonical" href="http://localhost:5173/policies/shipping" />');
    expect(head(await page(a, '/cart'))).not.toContain('rel="canonical"'); // private pages are left out of search
  });

  it("uses the lot's photo as the preview image, as a full address", async () => {
    const { app: a } = await makeApp({ config: { staticDir: dist } });
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
    const up = await request(a).put('/api/admin/products/prd-001/photos/0').set('Authorization', `Bearer ${await asAdmin(a)}`).set('Content-Type', 'image/jpeg').send(jpeg);
    expect(meta(await page(a, '/shop/blue-rim-halfmoon-male'), 'og:image')).toBe(`http://localhost:5173${up.body.photos[0]}`);
    // The home page and the shop share with a photo of a fish for sale.
    expect(meta(await page(a, '/'), 'og:image')).toBe(`http://localhost:5173${up.body.photos[0]}`);
    expect(meta(await page(a, '/shop'), 'og:image')).toBe(`http://localhost:5173${up.body.photos[0]}`);
  });

  it('escapes what admins typed, so it cannot break out of the tag', async () => {
    const { app: a, store } = await makeApp({ config: { staticDir: dist } });
    store.products[0].name = 'Fish "x" <script>alert(1)</script>';
    const html = await page(a, `/shop/${store.products[0].slug}`);
    expect(head(html)).not.toContain('<script>');
    expect(meta(html, 'og:title')).toContain('Fish &quot;x&quot; &lt;script&gt;');
  });

  it('falls back to the shop itself for other pages and unknown or hidden lots', async () => {
    const { app: a, store } = await makeApp({ config: { staticDir: dist } });
    store.products.find((p) => p.slug === 'black-samurai-plakat-male').status = 'inactive';
    for (const url of ['/cart', '/shop/no-such-fish', '/shop/black-samurai-plakat-male']) {
      expect(meta(await page(a, url), 'og:title'), url).toBe('BettaHub — Live bettas, lot by lot');
    }
  });
});

describe('search engines', () => {
  it('lists every public page and every lot on sale in the sitemap, and nothing private', async () => {
    const { app: a, store } = await makeApp({ config: { staticDir: dist } });
    store.products.find((p) => p.slug === 'black-samurai-plakat-male').status = 'inactive';
    const res = await request(a).get('/sitemap.xml');
    expect(res.headers['content-type']).toMatch(/application\/xml/);
    const locs = [...res.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toContain('http://localhost:5173/shop/blue-rim-halfmoon-male');
    expect(locs).toContain('http://localhost:5173/policies/returns');
    expect(locs).not.toContain('http://localhost:5173/shop/black-samurai-plakat-male'); // hidden
    expect(locs.filter((u) => u.includes('/shop/'))).toHaveLength(store.products.filter((p) => p.status === 'active').length);
    expect(locs.some((u) => /admin|account|checkout/.test(u))).toBe(false);
  });

  it('keeps crawlers out of private pages and points them at the sitemap', async () => {
    const res = await request(await app()).get('/robots.txt');
    expect(res.headers['content-type']).toMatch(/text\/plain/);
    expect(res.text).toContain('Disallow: /admin');
    expect(res.text).toContain('Disallow: /account');
    expect(res.text).toContain('Sitemap: http://localhost:5173/sitemap.xml');
    expect(res.text).not.toMatch(/Disallow: \/shop/);
  });
});

describe('search results (structured product data)', () => {
  const data = (html) => {
    const m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    return m && JSON.parse(m[1]);
  };
  const page = async (a, url) => (await request(a).get(url).set('Accept', 'text/html')).text;

  it('gives each lot its price and stock, with ratings from real reviews only', async () => {
    const { app: a, store } = await makeApp({ config: { staticDir: dist } });
    const d = data(await page(a, '/shop/blue-rim-halfmoon-male'));
    expect(d).toMatchObject({ '@type': 'Product', name: 'Blue Rim Halfmoon', sku: 'BH-F-001', offers: { price: 450, priceCurrency: 'PHP', availability: 'https://schema.org/InStock' } });
    expect(d.aggregateRating).toBeUndefined(); // its reviews are samples

    store.reviews.push({ id: 'rev-real', productId: 'prd-001', rating: 4, status: 'approved', sample: false, body: 'Good fish.', createdAt: new Date().toISOString() });
    store.products.find((p) => p.id === 'prd-001').stock = 0;
    const after = data(await page(a, '/shop/blue-rim-halfmoon-male'));
    expect(after.aggregateRating).toEqual({ '@type': 'AggregateRating', ratingValue: 4, reviewCount: 1 });
    expect(after.offers.availability).toBe('https://schema.org/OutOfStock');
  });

  it('cannot be broken out of by product text, and is only on lot pages', async () => {
    const { app: a, store } = await makeApp({ config: { staticDir: dist } });
    store.products[0].description = 'Nice </script><script>alert(1)</script>';
    const html = await page(a, `/shop/${store.products[0].slug}`);
    expect(html).not.toContain('<script>alert(1)');
    expect(data(html).description).toBe('Nice </script><script>alert(1)</script>'); // still reads back correctly
    expect(data(await page(a, '/shop'))).toBeNull();
  });
});

it("keeps $' and $& in product text literal (they are special in string replace)", async () => {
  const { app: a, store } = await makeApp({ config: { staticDir: dist } });
  store.products[0].description = "Was $' now $& only";
  const html = (await request(a).get(`/shop/${store.products[0].slug}`).set('Accept', 'text/html')).text;
  expect(html).toContain("Was $' now $&amp; only");
  expect(html.match(/<div id="root">/g)).toHaveLength(1); // the page was not pasted into itself
});

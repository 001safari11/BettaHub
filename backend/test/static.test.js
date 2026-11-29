import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { makeApp } from './helpers.js';

// A stand-in for frontend/dist: the real build is not needed to test how it is served.
let dist;
beforeAll(() => {
  dist = fs.mkdtempSync(path.join(os.tmpdir(), 'bettahub-dist-'));
  fs.mkdirSync(path.join(dist, 'assets'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>BettaHub</title><div id="root"></div>');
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

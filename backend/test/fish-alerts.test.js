import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, makeApp } from './helpers.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('notify me about new fish', () => {
  it('emails each waiting address once when a fish is listed, then forgets it', async () => {
    const sent = [];
    const { app, store } = await makeApp({ mailer: { mode: 'test', sendEmail: async (m) => { sent.push(m); } } });
    await request(app).post('/api/new-fish-alerts').send({ email: 'Fan@Example.com ' }).expect(204);
    await request(app).post('/api/new-fish-alerts').send({ email: 'fan@example.com' }).expect(204);
    await request(app).post('/api/new-fish-alerts').send({ email: 'nope' }).expect(400);
    expect(store.fishAlerts).toEqual(['fan@example.com']);

    const token = await asAdmin(app);
    const fish = store.products.find((p) => p.type === 'fish');
    const { id, lot, slug, soldCount, createdAt, ...body } = fish;
    await request(app).post('/api/admin/products').set('Authorization', `Bearer ${token}`)
      .send({ ...body, name: 'Alert Test Betta', sku: 'ALERT-1' }).expect(201);
    await tick();
    expect(sent.map((m) => m.to)).toEqual(['fan@example.com']);
    expect(sent[0].subject).toBe('New betta at BettaHub: Alert Test Betta');
    expect(store.fishAlerts).toEqual([]);
  });
});

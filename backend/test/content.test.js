import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

describe('content and contact', () => {
  it('serves store info, FAQs, testimonials and active shipping methods', async () => {
    const { app } = await makeApp();
    expect((await request(app).get('/api/store-info')).body.name).toBe('BettaHub');
    expect((await request(app).get('/api/faqs')).body.items.length).toBeGreaterThan(0);
    const testimonials = (await request(app).get('/api/testimonials')).body;
    expect(testimonials.sample).toBe(true);
    expect(testimonials.items[0].sample).toBe(true);
    const ship = await request(app).get('/api/shipping-methods');
    expect(ship.body.items.map((s) => s.provider)).toEqual(['Lalamove', 'J&T Express', 'LBC']);
  });

  it('accepts a valid contact message and stores it', async () => {
    const { app, store } = await makeApp();
    const res = await request(app).post('/api/contact').send({ name: 'Ana', email: 'ana@mail.com', subject: 'Order', message: 'Where is my order?' });
    expect(res.status).toBe(201);
    expect(store.contactMessages).toHaveLength(1);
  });

  it('rejects an empty contact message with field errors', async () => {
    const { app } = await makeApp();
    const res = await request(app).post('/api/contact').send({ name: '', email: 'bad', message: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('email');
  });

  it('does not let one app instance see another instance writes', async () => {
    const a = await makeApp();
    await request(a.app).post('/api/contact').send({ name: 'Ana', email: 'ana@mail.com', subject: 'Hi', message: 'Hello there' });
    const b = await makeApp();
    expect(b.store.contactMessages).toHaveLength(0);
  });
});

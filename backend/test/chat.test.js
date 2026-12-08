import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { makeApp } from './helpers.js';

const ask = async (message) => {
  const { app } = await makeApp();
  return request(app).post('/api/chat').send({ message });
};

describe('chat assistant (demo)', () => {
  it('answers from the FAQ and says which one', async () => {
    const res = await ask('can you really ship a live betta to me?');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mode: 'demo', handoff: false });
    expect(res.body.reply).toMatch(/oxygenated bag/);
    expect(res.body.sources).toEqual([{ type: 'faq', id: 'faq-001', title: 'Can live bettas really be shipped?' }]);
  });

  it('answers a short one-keyword question from its FAQ', async () => {
    const res = await ask('how can I pay?');
    expect(res.body.handoff).toBe(false);
    expect(res.body.sources).toEqual([{ type: 'faq', id: 'faq-006', title: 'How can I pay?' }]);
  });

  it('answers opening hours and contact details from the store info', async () => {
    const hours = await ask('What time do you open on Saturday?');
    expect(hours.body.reply).toContain('Mon–Sat, 10 AM – 6 PM');
    const contact = await ask('what is your email');
    expect(contact.body.reply).toContain('hello@bettahub.example');
  });

  it('lists the delivery options with their fees', async () => {
    const res = await ask('how much is the shipping fee?');
    expect(res.body.reply).toMatch(/Lalamove.*₱180/s);
  });

  it('points to the right page for orders, bookings and refunds', async () => {
    expect((await ask('where is my order BH-1001?')).body.links).toEqual([{ label: 'Your orders', href: '/account' }]);
    expect((await ask('I want to book a consultation')).body.links).toEqual([{ label: 'Book a visit', href: '/appointments' }]);
    expect((await ask('my fish arrived dead, refund please')).body.links).toEqual([{ label: 'Your orders', href: '/account' }]);
  });

  it('quotes the refund policy from the FAQ instead of restating it', async () => {
    const res = await ask('my fish arrived dead, what do I do?');
    expect(res.body.reply).toContain('unboxing video within 2 hours');
    expect(res.body.sources).toContainEqual(expect.objectContaining({ type: 'faq', title: 'What if my fish arrives dead?' }));
  });

  it('hands off to staff when it has no answer', async () => {
    const res = await ask('Do you sell axolotls in bulk to resellers abroad?');
    expect(res.body).toMatchObject({ handoff: true, sources: [] });
    expect(res.body.reply).toMatch(/message/i);
  });

  it('greets and suggests questions', async () => {
    const res = await ask('hello!');
    expect(res.body.handoff).toBe(false);
    expect(res.body.suggestions.length).toBeGreaterThan(0);
  });

  it('validates the message', async () => {
    expect((await ask('   ')).status).toBe(400);
    expect((await ask('x'.repeat(501))).status).toBe(400);
  });
});

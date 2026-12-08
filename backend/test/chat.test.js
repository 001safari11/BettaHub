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

  it('understands Tagalog and Taglish and answers in Tagalog', async () => {
    const pay = await ask('Paano po magbayad?');
    expect(pay.body).toMatchObject({ lang: 'tl', handoff: false });
    expect(pay.body.sources).toEqual([expect.objectContaining({ id: 'faq-006' })]);
    expect(pay.body.reply).toMatch(/^Mula sa aming FAQ/);

    const fees = await ask('magkano po ang shipping?');
    expect(fees.body.reply).toMatch(/^Mga pagpipiliang delivery:.*Lalamove.*₱180/s);
    expect((await ask('Anong oras po kayo bukas?')).body.reply).toContain('Bukas po kami Mon–Sat');

    const dead = await ask('namatay po yung isda pagdating');
    expect(dead.body.links).toEqual([{ label: 'Mga order ko', href: '/account' }]);
    expect(dead.body.sources).toContainEqual(expect.objectContaining({ id: 'faq-003' }));

    expect((await ask('baguhan lang po ako, ano kailangan ko?')).body.sources).toEqual([expect.objectContaining({ id: 'faq-004' })]);
    expect((await ask('Alin pong courier ang dapat kong piliin?')).body).toMatchObject({ lang: 'tl', sources: [expect.objectContaining({ id: 'faq-002' })] });
    expect((await ask('Kumusta po!')).body.reply).toMatch(/^Kumusta po! Ako ang assistant/);
    expect((await ask('may axolotl ba kayo?')).body).toMatchObject({ lang: 'tl', handoff: true, reply: expect.stringMatching(/^Wala pa po akong sagot/) });
  });

  it('keeps English questions in English', async () => {
    for (const q of ['how can I pay?', 'Do you ship to Davao?', 'I want to book a consultation', 'what is your email']) {
      expect((await ask(q)).body.lang).toBe('en');
    }
  });

  it('validates the message', async () => {
    expect((await ask('   ')).status).toBe(400);
    expect((await ask('x'.repeat(501))).status).toBe(400);
  });
});

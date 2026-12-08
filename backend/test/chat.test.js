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
    const res = await ask('can I pick up?');
    expect(res.body.handoff).toBe(false);
    expect(res.body.sources).toContainEqual({ type: 'faq', id: 'faq-005', title: 'Can I pick up my order?' });
  });

  it("answers payment from the shop's current settings, not a stale FAQ", async () => {
    const { app, store } = await makeApp({ payments: { mode: 'unavailable' } });
    store.faqs = [{ id: 'faq-pay', question: 'How can I pay?', answer: 'Online through Xendit. Payments are in test mode.' }];
    store.storeInfo = { ...store.storeInfo, payment: { gcashNumber: '09170000001', banks: [{ bankName: 'BDO' }, { bankName: 'BPI' }], cod: true } };
    store.storeImages = new Map([['qr0', { label: 'GCash', at: new Date().toISOString() }]]);
    const chat = async (message) => (await request(app).post('/api/chat').send({ message })).body;

    const en = await chat('how can I pay?');
    expect(en.reply).toBe('You can pay by GCash, bank transfer (BDO, BPI), scanning our QR code (GCash) or cash on delivery. After you place your order, your order page shows the amount and the account details to pay to.');
    expect(en.sources).toEqual([{ type: 'store', id: 'payment', title: 'Payment options' }]);
    expect((await chat('Paano po magbayad?')).reply).toMatch(/^Puwede po kayong magbayad sa GCash, bank transfer \(BDO, BPI\)/);

    store.storeInfo = { ...store.storeInfo, payment: {} };
    store.storeImages = new Map();
    expect((await chat('can I pay by gcash?')).reply).toMatch(/not set up yet/);
  });

  it('offers paying online only when online payment takes money', async () => {
    expect((await ask('how can I pay?')).body.reply).toMatch(/card or e-wallet online/); // the local demo stands in for it
    const { app } = await makeApp({ payments: { mode: 'xendit', live: false } });
    expect((await request(app).post('/api/chat').send({ message: 'how can I pay?' })).body.reply).not.toMatch(/online/);
  });

  it('does not attach an unrelated answer', async () => {
    const order = await ask('where is my order?');
    expect(order.body).toMatchObject({ sources: [], links: [{ label: 'Your orders', href: '/account' }] });
    const arrive = await ask('what time will my fish arrive?');
    expect(arrive.body.sources).toEqual([expect.objectContaining({ id: 'shipping' })]); // delivery times, not the dead-on-arrival FAQ
    expect((await ask('what is the fastest courier?')).body.reply).toMatch(/Same day/);
    expect((await ask('can I change my address?')).body.sources).toEqual([]); // not the shop's address
    expect((await ask('ipapadala ba bukas?')).body.sources).toEqual([]); // "bukas" here is "tomorrow", not opening hours
  });

  it('explains how to order', async () => {
    expect((await ask('how do I order?')).body).toMatchObject({ handoff: false, links: [{ label: 'Go to the shop', href: '/shop' }] });
    expect((await ask('paano po bumili?')).body.reply).toMatch(/^Pumili po ng isda o supply sa Shop/);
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
    const ship = await ask('pwede ba ipadala ang buhay na isda?');
    expect(ship.body).toMatchObject({ lang: 'tl', handoff: false });
    expect(ship.body.sources).toEqual([expect.objectContaining({ id: 'faq-001' })]);
    expect(ship.body.reply).toMatch(/^Mula sa aming FAQ/);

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

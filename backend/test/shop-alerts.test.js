import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asCustomer, makeApp, placeOrder } from './helpers.js';
import { createShopAlerts } from '../src/mail/shopAlerts.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const tick = () => new Promise((r) => setTimeout(r, 0));

async function setup() {
  const sent = [];
  const ctx = await makeApp({ mailer: { mode: 'test', sendEmail: async (m) => { sent.push(m); } } });
  ctx.store.storeInfo.payment = { ...ctx.store.storeInfo.payment, cod: true };
  return { ...ctx, sent, token: await asCustomer(ctx.app) };
}
const toShop = (sent) => sent.filter((m) => m.to === 'hello@bettahub.example');

describe('shop alerts and the order-received email', () => {
  it('tells the buyer their order was received and the shop that a new order came in', async () => {
    const ctx = await setup();
    const order = (await placeOrder(ctx.app, ctx.token)).body.order;
    await tick();
    const buyer = ctx.sent.find((m) => m.to === 'customer@bettahub.test');
    expect(buyer.subject).toBe(`We received your BettaHub order ${order.number}`);
    expect(buyer.text).toContain('2 × Blue Rim Halfmoon');
    expect(buyer.text).toContain('Cash on delivery: pay the courier');
    const [shop] = toShop(ctx.sent);
    expect(shop.subject).toBe(`[BettaHub] New order ${order.number}: ₱${order.total.toLocaleString('en-PH')}`);
    expect(shop.text).toContain(`http://localhost:5173/admin/orders/${order.number}`);
  });

  it('alerts the shop when a buyer sends a payment reference or picks cash on delivery', async () => {
    const ctx = await setup();
    const a = (await placeOrder(ctx.app, ctx.token)).body.order;
    await request(ctx.app).post(`/api/account/orders/${a.number}/payment-sent`).set(auth(ctx.token)).send({ method: 'gcash', reference: '1234567890123' });
    const b = (await placeOrder(ctx.app, ctx.token)).body.order;
    await request(ctx.app).post(`/api/account/orders/${b.number}/cod`).set(auth(ctx.token));
    await tick();
    const subjects = toShop(ctx.sent).map((m) => m.subject);
    expect(subjects).toContain(`[BettaHub] Check payment for order ${a.number}: ₱${a.total.toLocaleString('en-PH')}`);
    expect(subjects).toContain(`[BettaHub] Order ${b.number} is cash on delivery: ready to pack`);
    expect(toShop(ctx.sent).find((m) => m.subject.includes('Check payment')).text).toContain('Reference: 1234567890123');
  });

  it('alerts the shop about a contact message', async () => {
    const ctx = await setup();
    await request(ctx.app).post('/api/contact').send({ name: 'Ana', email: 'ana@mail.com', subject: 'Pickup?', message: 'Can I pick up on Saturday?' });
    await tick();
    const [m] = toShop(ctx.sent);
    expect(m.subject).toBe('[BettaHub] New message from Ana');
    expect(m.text).toMatch(/Subject: Pickup\?\n\nCan I pick up on Saturday\?/);
    expect(m.text).toContain('/admin/messages');
  });

  it('writes booking and refund alerts with a link to their admin page', async () => {
    const sent = [];
    const store = { storeInfo: { email: 'shop@x.co', name: 'BettaHub' }, users: [{ id: 'u1', fullName: 'Ana', email: 'ana@mail.com' }], orders: [{ id: 'o1', number: 'BH-1001' }] };
    const alert = createShopAlerts(store, { sendEmail: async (m) => sent.push(m) }, 'https://shop.test');
    alert('appointment', { number: 'AP-1', userId: 'u1', type: 'consultation', startsAt: '2026-12-20T02:00:00Z', notes: 'Fin rot' });
    alert('refund', { number: 'RF-1', userId: 'u1', orderId: 'o1', requestedAmount: 450, reason: 'dead_on_arrival', details: '' });
    await tick();
    expect(sent[0].subject).toMatch(/^\[BettaHub\] New booking AP-1: Dec 20, 2026, 10:00/);
    expect(sent[0].text).toContain('Ana <ana@mail.com> booked consultation');
    expect(sent[0].text).toContain('https://shop.test/admin/appointments');
    expect(sent[1].subject).toBe('[BettaHub] Refund request RF-1: ₱450');
    expect(sent[1].text).toContain('on order BH-1001');
  });

  it('sends nothing when the shop has no email set', async () => {
    const sent = [];
    createShopAlerts({ storeInfo: {}, users: [] }, { sendEmail: async (m) => sent.push(m) }, '')('message', { name: 'A', email: 'a@b.co', message: 'hello' });
    await tick();
    expect(sent).toEqual([]);
  });
});

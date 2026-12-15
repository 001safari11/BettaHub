import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp, placeOrder } from './helpers.js';
import { createMailer } from '../src/mail/mailer.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const tick = () => new Promise((r) => setTimeout(r, 0)); // emails are sent without being awaited

async function setup({ failing = false } = {}) {
  const sent = [];
  const mailer = { mode: 'test', sendEmail: async (m) => { if (failing) throw new Error('Brevo answered 500'); sent.push(m); } };
  const ctx = await makeApp({ mailer });
  const token = await asCustomer(ctx.app);
  const order = (await placeOrder(ctx.app, token)).body.order;
  await tick();
  sent.length = 0; // the order-received and shop emails are covered in shop-alerts.test.js
  const pay = async () => {
    const { body } = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(token));
    return request(ctx.app).post(`/api/payments/demo/${body.payment.providerSessionId}/simulate`).set(auth(token)).send({ outcome: 'paid' });
  };
  const setStatus = async (body) => request(ctx.app).patch(`/api/admin/orders/${order.number}/status`).set(auth(await asAdmin(ctx.app))).send(body);
  return { ...ctx, sent, token, order, pay, setStatus };
}

describe('order emails', () => {
  it('confirms a paid order once, to the customer', async () => {
    const ctx = await setup();
    await ctx.pay();
    await request(ctx.app).post(`/api/account/orders/${ctx.order.number}/payment/check`).set(auth(ctx.token)); // settles again: no second email
    await tick();
    expect(ctx.sent).toHaveLength(1);
    expect(ctx.sent[0]).toMatchObject({ to: 'customer@bettahub.test', subject: `Receipt: BettaHub order ${ctx.order.number} is paid and confirmed` });
    expect(ctx.sent[0].text).toMatch(/\nRECEIPT\nOrder: BH-\d+\nAmount paid: ₱/);
    expect(ctx.sent[0].text).toContain(`http://localhost:5173/account/orders/${ctx.order.number}`);
    expect(ctx.sent[0].text).toContain('2 × Blue Rim Halfmoon');
  });

  it('sends the tracking number and the courier tracking link when shipped', async () => {
    const ctx = await setup();
    await ctx.pay();
    const admin = await asAdmin(ctx.app);
    await request(ctx.app).patch('/api/admin/shipping-methods/ship-jnt').set(auth(admin)).send({ trackingUrlTemplate: 'https://track.example/?no={tracking}' });
    expect((await ctx.setStatus({ status: 'shipped', trackingNumber: 'JT123' })).status).toBe(200);
    await tick();
    const mail = ctx.sent.at(-1);
    expect(mail.subject).toBe(`Your BettaHub order ${ctx.order.number} has shipped`);
    expect(mail.text).toContain('Tracking number: JT123.');
    expect(mail.text).toContain('https://track.example/?no=JT123');
  });

  it("sends Lalamove's live-map link as the tracking, and refuses a long value that is not a link", async () => {
    const ctx = await setup();
    await ctx.pay();
    expect((await ctx.setStatus({ status: 'shipped', trackingNumber: 'x'.repeat(41) })).body.error.fields).toHaveProperty('trackingNumber');
    const map = 'https://share.lalamove.com/?PH1234567890&lang=en_PH&sign=' + 'a'.repeat(64);
    expect((await ctx.setStatus({ status: 'shipped', trackingNumber: map })).status).toBe(200);
    await tick();
    expect(ctx.sent.at(-1).text).toContain(`Watch the delivery live on the map: ${map}`);
    const mine = await request(ctx.app).get(`/api/account/orders/${ctx.order.number}`).set(auth(ctx.token));
    expect(mine.body.order.shippingMethod.trackingUrl).toBe(map);
  });

  it('says when it is out for delivery, then asks for a review of each item once delivered', async () => {
    const ctx = await setup();
    await ctx.pay();
    await ctx.setStatus({ status: 'shipped', trackingNumber: 'JT9' });
    await ctx.setStatus({ status: 'out_for_delivery' });
    await ctx.setStatus({ status: 'delivered' });
    await tick();
    const [out, delivered] = ctx.sent.slice(-2);
    expect(out.subject).toBe(`Your BettaHub order ${ctx.order.number} arrives today`);
    expect(out.text).toContain('Tracking number: JT9.');
    expect(delivered.subject).toBe(`Your BettaHub order ${ctx.order.number} was delivered`);
    expect(delivered.text).toContain('Blue Rim Halfmoon: http://localhost:5173/shop/blue-rim-halfmoon-male#reviews-title');
    expect(ctx.sent.map((m) => m.subject.split(' ').at(-1))).toEqual(['confirmed', 'shipped', 'today', 'delivered']);
  });

  it('tells the customer why a paid order was cancelled and that a refund is owed', async () => {
    const ctx = await setup();
    await ctx.pay();
    await ctx.setStatus({ status: 'cancelled', note: 'This fish fell ill before shipping.' });
    await tick();
    const mail = ctx.sent.at(-1);
    expect(mail.subject).toBe(`Your BettaHub order ${ctx.order.number} was cancelled`);
    expect(mail.text).toContain('Reason: This fish fell ill before shipping.');
    expect(mail.text).toContain('We owe you a refund');
  });

  it('does not email when the customer cancels their own unpaid order', async () => {
    const ctx = await setup();
    await request(ctx.app).post(`/api/account/orders/${ctx.order.number}/cancel`).set(auth(ctx.token));
    await tick();
    expect(ctx.sent).toEqual([]);
  });

  it('a failed email never fails the order change', async () => {
    const ctx = await setup({ failing: true });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await ctx.pay()).status).toBe(200);
    await tick();
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('not sent: Brevo answered 500'));
    spy.mockRestore();
    expect(ctx.store.orders.find((o) => o.number === ctx.order.number).paymentStatus).toBe('paid');
  });

  it('demo mode logs the subject only, never the address', async () => {
    const spy = vi.spyOn(console, 'info').mockImplementation(() => {});
    await createMailer({}).sendEmail({ to: 'someone@example.ph', subject: 'Hello', text: 'x' });
    expect(spy.mock.calls.flat().join(' ')).not.toContain('someone@example.ph');
    spy.mockRestore();
  });
});

it('says plainly that the order was cancelled when the shop gives no reason', async () => {
  const ctx = await setup();
  await ctx.setStatus({ status: 'cancelled' }); // unpaid: no note needed
  await tick();
  expect(ctx.sent.at(-1).text).toContain("We've cancelled this order.");
});

describe('review reminder', () => {
  const DAY = 864e5;
  const delivered = async (ctx) => {
    await ctx.pay();
    await ctx.setStatus({ status: 'shipped', trackingNumber: 'JT1' });
    await ctx.setStatus({ status: 'out_for_delivery' });
    await ctx.setStatus({ status: 'delivered' });
    await tick();
    ctx.store.reviews = []; // the demo customer's sample review would count as already reviewed
    return ctx.store.orders.find((o) => o.number === ctx.order.number);
  };

  it('asks once, 3 to 7 days after delivery, only for items not yet reviewed', async () => {
    const { remindReviews } = await import('../src/mail/reviewReminders.js');
    const { createWrites } = await import('../src/db/writes.js');
    const ctx = await setup();
    const o = await delivered(ctx);
    const notify = (await import('../src/mail/orderEmails.js')).createOrderNotifier(ctx.store, { sendEmail: async (m) => ctx.sent.push(m) }, 'http://localhost:5173');
    const at = Date.parse(o.statusHistory.at(-1).at);
    const writes = createWrites(null);
    const before = ctx.sent.length;

    expect(await remindReviews(ctx.store, writes, notify, new Date(at + 2 * DAY))).toBe(0); // too soon
    expect(await remindReviews(ctx.store, writes, notify, new Date(at + 3 * DAY))).toBe(1);
    await tick();
    const mail = ctx.sent.at(-1);
    expect(ctx.sent).toHaveLength(before + 1);
    expect(mail.subject).toBe(`How are your new bettas settling in? (order ${o.number})`);
    expect(mail.text).toContain('Blue Rim Halfmoon: http://localhost:5173/shop/blue-rim-halfmoon-male#reviews-title');
    expect(await remindReviews(ctx.store, writes, notify, new Date(at + 4 * DAY))).toBe(0); // only once
  });

  it('skips orders already reviewed in full, and old orders', async () => {
    const { remindReviews } = await import('../src/mail/reviewReminders.js');
    const { createWrites } = await import('../src/db/writes.js');
    const ctx = await setup();
    const o = await delivered(ctx);
    const at = Date.parse(o.statusHistory.at(-1).at);
    const calls = [];
    const notify = (order, kind) => calls.push(kind);
    expect(await remindReviews(ctx.store, createWrites(null), notify, new Date(at + 8 * DAY))).toBe(0); // older than a week
    for (const i of o.items) ctx.store.reviews.push({ userId: o.userId, productId: i.productId });
    expect(await remindReviews(ctx.store, createWrites(null), notify, new Date(at + 3 * DAY))).toBe(0);
    expect(calls).toEqual([]);
  });

  it('is claimed in the database so two servers never both send it', async () => {
    const { createTestDb, makePgApp } = await import('./helpers.js');
    const { createWrites } = await import('../src/db/writes.js');
    const { db, store } = await makePgApp(await createTestDb());
    const order = store.orders[0];
    const writes = createWrites(db);
    expect(await writes.markReviewReminded(order, new Date().toISOString())).toBe(true);
    expect(await writes.markReviewReminded(order, new Date().toISOString())).toBe(false);
  });
});

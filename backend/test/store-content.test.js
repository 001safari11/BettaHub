import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makeApp, makePgApp, placeOrder } from './helpers.js';
import { expireUnpaidOrders } from '../src/payments/settle.js';

const auth = (t) => ({ Authorization: `Bearer ${t}` });
const DETAILS = {
  name: 'BettaHub', tagline: 'Live bettas, lot by lot', email: 'Hello@BettaHub.ph', phone: '0917 555 0101',
  address: '12 Isda St, Quezon City', hours: 'Tue–Sun, 11 AM – 7 PM',
  social: [{ platform: 'facebook', url: 'https://facebook.com/bettahubph' }, { platform: 'instagram', url: 'https://instagram.com/bettahubph' }],
};

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, admin: await asAdmin(ctx.app) };
}

describe('store details', () => {
  it('starts as placeholders and becomes real once an admin saves them', async () => {
    const ctx = await setup();
    expect((await request(ctx.app).get('/api/store-info')).body.placeholder).toBe(true);
    const res = await request(ctx.app).put('/api/admin/store-info').set(auth(ctx.admin)).send(DETAILS);
    expect(res.status).toBe(200);
    const pub = (await request(ctx.app).get('/api/store-info')).body;
    expect(pub).toMatchObject({ placeholder: false, email: 'hello@bettahub.ph', hours: 'Tue–Sun, 11 AM – 7 PM' });
    expect(pub.social).toEqual([
      { platform: 'facebook', label: 'Facebook', url: 'https://facebook.com/bettahubph' },
      { platform: 'instagram', label: 'Instagram', url: 'https://instagram.com/bettahubph' },
    ]);
  });

  it('offers GCash, bank and cash on delivery; a COD order ships unpaid and is marked paid on delivery', async () => {
    const ctx = await setup();
    const customer = await asCustomer(ctx.app);
    const order = (await placeOrder(ctx.app, customer)).body.order;
    const cod = () => request(ctx.app).post(`/api/account/orders/${order.number}/cod`).set(auth(customer));
    expect((await cod()).body.error.code).toBe('COD_OFF');

    const payment = { gcashName: 'G. B.', gcashNumber: '0935 003 7057', bankName: '', bankAccountName: '', bankAccountNumber: '', cod: true };
    await request(ctx.app).put('/api/admin/store-info').set(auth(ctx.admin)).send({ ...DETAILS, payment });
    expect((await request(ctx.app).get('/api/store-info')).body.payment).toEqual({ ...payment, banks: [], qrs: [] });

    const res = await cod();
    expect(res.body.order).toMatchObject({ status: 'processing', paymentStatus: 'unpaid' });
    expect((await cod()).status).toBe(409);
    const admin = (path, body) => request(ctx.app).patch(`/api/admin/orders/${order.number}/${path}`).set(auth(ctx.admin)).send(body);
    await admin('status', { status: 'shipped', trackingNumber: 'JT1' });
    await admin('status', { status: 'delivered' });
    const paid = await admin('paid', { reference: 'COD remitted' });
    expect(paid.body.order).toMatchObject({ status: 'delivered', paymentStatus: 'paid' });
  });

  it("takes the buyer's payment reference, keeps the order from auto-cancelling, and the shop then marks it paid", async () => {
    const ctx = await makePgApp(await createTestDb());
    const customer = await asCustomer(ctx.app);
    const order = (await placeOrder(ctx.app, customer)).body.order;
    const sent = (body) => request(ctx.app).post(`/api/account/orders/${order.number}/payment-sent`).set(auth(customer)).send(body);
    expect((await sent({ method: 'gcash', reference: '12' })).body.error.fields).toHaveProperty('reference');
    expect((await sent({ method: 'paypal', reference: '1234567' })).body.error.fields).toHaveProperty('method');

    const res = await sent({ method: 'gcash', reference: ' 9012 345 678 ' });
    expect(res.body.order).toMatchObject({ status: 'pending', paymentStatus: 'unpaid', paymentReference: '9012 345 678' });
    expect(res.body.order.statusHistory.at(-1).note).toBe('Buyer says paid by GCash, reference 9012 345 678');
    expect((await request(ctx.app).post(`/api/account/orders/${order.number}/payment-sent`).set(auth(await asAdmin(ctx.app))).send({ method: 'bank', reference: '5555' })).status).toBe(404);

    expect(await expireUnpaidOrders(ctx.store, {}, () => {}, { maxAgeMs: 0 })).toBe(0); // the shop checks it, not the clock

    const paid = await request(ctx.app).patch(`/api/admin/orders/${order.number}/paid`).set(auth(await asAdmin(ctx.app))).send({ reference: '9012 345 678' });
    expect(paid.body.order).toMatchObject({ status: 'processing', paymentStatus: 'paid' });
    expect((await sent({ method: 'gcash', reference: '1111' })).status).toBe(409);
  });

  it('keeps several bank accounts and refuses one without an account number', async () => {
    const ctx = await setup();
    const put = (banks) => request(ctx.app).put('/api/admin/store-info').set(auth(ctx.admin)).send({ ...DETAILS, payment: { banks } });
    const bad = await put([{ bankName: 'BDO', accountNumber: ' ' }]);
    expect(bad.body.error.fields).toHaveProperty(['payment.banks.0.accountNumber']);
    const banks = [{ bankName: 'BDO', accountName: 'G. B.', accountNumber: '0012 3456 7890' }, { bankName: 'MariBank', accountName: '', accountNumber: '9876' }];
    expect((await put(banks)).status).toBe(200);
    expect((await request(ctx.app).get('/api/store-info')).body.payment.banks).toEqual(banks);
  });

  it('feeds the chat assistant', async () => {
    const ctx = await setup();
    await request(ctx.app).put('/api/admin/store-info').set(auth(ctx.admin)).send(DETAILS);
    const res = await request(ctx.app).post('/api/chat').send({ message: 'what are your opening hours?' });
    expect(res.body.reply).toContain('Tue–Sun, 11 AM – 7 PM');
  });

  it('validates email, social links and required fields', async () => {
    const ctx = await setup();
    const res = await request(ctx.app).put('/api/admin/store-info').set(auth(ctx.admin))
      .send({ ...DETAILS, email: 'nope', hours: '', social: [{ platform: 'myspace', url: 'http://x' }] });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['email', 'hours', 'social.0.platform', 'social.0.url']);
  });

  it('is for admins only', async () => {
    const ctx = await setup();
    const customer = await asCustomer(ctx.app);
    expect((await request(ctx.app).put('/api/admin/store-info').set(auth(customer)).send(DETAILS)).status).toBe(403);
  });
});

describe('FAQ management', () => {
  const faq = { topic: 'Care', question: 'How often should I feed my betta?', answer: 'Two or three pellets, twice a day.' };

  it('marks the starter answers as samples until edited', async () => {
    const ctx = await setup();
    const items = (await request(ctx.app).get('/api/faqs')).body.items;
    expect(items.every((f) => f.sample)).toBe(true);
    const id = items[0].id;
    const res = await request(ctx.app).patch(`/api/admin/faqs/${id}`).set(auth(ctx.admin)).send({ answer: 'Yes, in an insulated box with a heat pack when needed.' });
    expect(res.body.faq).toMatchObject({ sample: false, answer: 'Yes, in an insulated box with a heat pack when needed.' });
    expect(res.body.faq.topic).toBe(items[0].topic); // fields not sent are left alone
    expect(res.body.faq.question).toBe(items[0].question);
  });

  it('adds, lists in order and deletes', async () => {
    const ctx = await setup();
    const created = await request(ctx.app).post('/api/admin/faqs').set(auth(ctx.admin)).send(faq);
    expect(created.status).toBe(201);
    let items = (await request(ctx.app).get('/api/faqs')).body.items;
    expect(items.at(-1)).toMatchObject({ ...faq, sample: false });
    expect((await request(ctx.app).delete(`/api/admin/faqs/${created.body.faq.id}`).set(auth(ctx.admin))).status).toBe(204);
    items = (await request(ctx.app).get('/api/faqs')).body.items;
    expect(items.some((f) => f.id === created.body.faq.id)).toBe(false);
  });

  it('validates and 404s', async () => {
    const ctx = await setup();
    const bad = await request(ctx.app).post('/api/admin/faqs').set(auth(ctx.admin)).send({ question: 'Hi', answer: '' });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['answer', 'question']);
    expect((await request(ctx.app).patch('/api/admin/faqs/faq-nope').set(auth(ctx.admin)).send({ answer: 'Something longer' })).status).toBe(404);
  });
});

describe('store content on Postgres', () => {
  it('keeps store details and FAQ changes after a restart', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    await request(a.app).put('/api/admin/store-info').set(auth(admin)).send(DETAILS);
    const created = (await request(a.app).post('/api/admin/faqs').set(auth(admin)).send(faq())).body.faq;
    await request(a.app).delete('/api/admin/faqs/faq-001').set(auth(admin));

    const b = await makePgApp(db);
    expect((await request(b.app).get('/api/store-info')).body).toMatchObject({ placeholder: false, phone: '0917 555 0101' });
    const ids = (await request(b.app).get('/api/faqs')).body.items.map((f) => f.id);
    expect(ids).toContain(created.id);
    expect(ids).not.toContain('faq-001');
  });
  it('keeps several labelled QR codes after a restart; saving store details does not touch them', async () => {
    const db = await createTestDb();
    const a = await makePgApp(db);
    const admin = await asAdmin(a.app);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 7)]);
    const upload = (slot, label, body) => request(a.app).put(`/api/admin/qr-codes/${slot}?label=${encodeURIComponent(label)}`)
      .set(auth(admin)).set('Content-Type', 'application/octet-stream').send(body);
    expect((await upload(0, 'QR Ph', Buffer.from('not an image'))).status).toBe(400);
    expect((await upload(0, ' ', png)).body.error.fields).toHaveProperty('label');
    expect((await upload(6, 'Too far', png)).status).toBe(404);
    await upload(0, 'QR Ph', png);
    const res = await upload(2, 'MariBank', png);
    expect(res.body.info.payment.qrs.map((q) => [q.slot, q.label])).toEqual([[0, 'QR Ph'], [2, 'MariBank']]);
    await request(a.app).patch('/api/admin/qr-codes/2').set(auth(admin)).send({ label: 'BPI' });
    await request(a.app).put('/api/admin/store-info').set(auth(admin)).send({ ...DETAILS, payment: { gcashNumber: '0917 000 0000', qrs: [{ slot: 0, label: 'x', url: 'https://evil.example/x.png' }] } });

    const b = await makePgApp(db);
    const qrs = (await request(b.app).get('/api/store-info')).body.payment.qrs;
    expect(qrs.map((q) => q.label)).toEqual(['QR Ph', 'BPI']);
    expect(qrs[0].url).toMatch(/^\/api\/store-images\/qr0\?v=\d+$/); // the server's own address, never one sent in
    const img = await request(b.app).get(qrs[1].url);
    expect(img.type).toBe('image/png');
    expect(Buffer.compare(img.body, png)).toBe(0);
    await request(b.app).delete('/api/admin/qr-codes/0').set(auth(await asAdmin(b.app)));
    expect((await request(b.app).get('/api/store-info')).body.payment.qrs.map((q) => q.label)).toEqual(['BPI']);
  });

  function faq() { return { topic: 'Care', question: 'How warm should the water be?', answer: 'Keep it between 25 and 28 °C.' }; }
});

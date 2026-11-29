import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, createTestDb, makePgApp } from './helpers.js';

// "Now" is Tuesday 1 Dec 2026, 10:00 in Manila (02:00 UTC), as in appointments.test.js.
const NOW = new Date('2026-12-01T02:00:00Z');
const manila = (date, time) => new Date(`${date}T${time}:00+08:00`).toISOString();
const auth = (t) => ({ Authorization: `Bearer ${t}` });

async function server(db) {
  const ctx = await makePgApp(db);
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}
async function signup(app, name) {
  return (await request(app).post('/api/auth/signup').send({ fullName: 'Other Person', username: name, email: `${name}@mail.com`, password: 'longenough1' })).body.token;
}
const book = (app, token, body) => request(app).post('/api/appointments').set(auth(token))
  .send({ type: 'consultation', startsAt: manila('2026-12-02', '10:00'), notes: 'Fin rot question', clientRequestId: crypto.randomUUID(), ...body });
const count = async (db, sql, params) => (await db.query(sql, params)).rows[0].n;

describe('appointments on Postgres', () => {
  let db;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    db = await createTestDb();
  });
  afterEach(() => vi.useRealTimers());

  it('keeps a booking, its cancellation and history after a restart', async () => {
    const a = await server(db);
    const booked = (await book(a.app, a.customer)).body.appointment;
    await request(a.app).post(`/api/account/appointments/${booked.number}/cancel`).set(auth(a.customer));
    const b = await server(db);
    const mine = (await request(b.app).get('/api/account/appointments').set(auth(b.customer))).body.items;
    const saved = mine.find((x) => x.number === booked.number);
    expect(saved).toMatchObject({ status: 'cancelled', startsAt: manila('2026-12-02', '10:00'), notes: 'Fin rot question' });
    expect(saved.history.map((h) => h.status)).toEqual(['pending', 'cancelled']);
  });

  it('gives the last place in a slot to only one of two servers', async () => {
    const [a, b] = await Promise.all([server(db), server(db)]);
    const other = await signup(b.app, 'other_one');
    const results = await Promise.all([book(a.app, a.customer), book(b.app, other)]); // consultations hold 1 per slot
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('SLOT_FULL');
    expect(await count(db, `SELECT count(*)::int AS n FROM appointments WHERE starts_at = $1 AND status IN ('pending', 'approved')`, [manila('2026-12-02', '10:00')])).toBe(1);
  });

  it('creates one booking when the same request reaches two servers', async () => {
    const [a, b] = await Promise.all([server(db), server(db)]);
    const clientRequestId = crypto.randomUUID();
    const results = await Promise.all([book(a.app, a.customer, { clientRequestId }), book(b.app, b.customer, { clientRequestId })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(results[0].body.appointment.number).toBe(results[1].body.appointment.number);
  });

  it('keeps a reschedule and an admin approval', async () => {
    const a = await server(db);
    const booked = (await book(a.app, a.customer)).body.appointment;
    await request(a.app).post(`/api/account/appointments/${booked.number}/reschedule`).set(auth(a.customer)).send({ startsAt: manila('2026-12-03', '11:00') });
    await request(a.app).patch(`/api/admin/appointments/${booked.number}/status`).set(auth(a.admin)).send({ status: 'approved', note: 'See you then' });
    const b = await server(db);
    const saved = (await request(b.app).get('/api/admin/appointments').set(auth(b.admin))).body.items.find((x) => x.number === booked.number);
    expect(saved).toMatchObject({ status: 'approved', startsAt: manila('2026-12-03', '11:00'), adminNote: 'See you then' });
  });

  it('refuses a status change based on a stale copy', async () => {
    const [a, b] = await Promise.all([server(db), server(db)]);
    const booked = (await book(a.app, a.customer)).body.appointment;
    b.store.appointments.push(structuredClone(a.store.appointments.find((x) => x.number === booked.number)));
    await request(a.app).post(`/api/account/appointments/${booked.number}/cancel`).set(auth(a.customer));
    const res = await request(b.app).patch(`/api/admin/appointments/${booked.number}/status`).set(auth(b.admin)).send({ status: 'approved' });
    expect(res.status).toBe(409);
    expect((await db.query('SELECT status FROM appointments WHERE number = $1', [booked.number])).rows[0].status).toBe('cancelled');
  });

  it('keeps edited booking rules', async () => {
    const a = await server(db);
    const settings = (await request(a.app).get('/api/admin/appointment-settings').set(auth(a.admin))).body.settings;
    const res = await request(a.app).put('/api/admin/appointment-settings').set(auth(a.admin)).send({ ...settings, changeCutoffHours: 24, closedDates: ['2026-12-24'] });
    expect(res.status).toBe(200);
    const b = await server(db);
    expect((await request(b.app).get('/api/appointments/settings')).body).toMatchObject({ changeCutoffHours: 24 });
  });
});

describe('refunds, reviews and messages on Postgres', () => {
  let db;
  beforeEach(async () => { db = await createTestDb(); });
  const ask = (ctx, token = ctx.customer) => request(ctx.app).post('/api/account/orders/BH-1001/refund-request').set(auth(token))
    .send({ reason: 'dead_on_arrival', details: 'The veiltail was not moving when I opened the box.', items: [{ productId: 'prd-006', quantity: 1 }] });

  it('keeps a refund request and each decision', async () => {
    const a = await server(db);
    const refund = (await ask(a)).body.refund;
    await request(a.app).patch(`/api/admin/refunds/${refund.number}`).set(auth(a.admin)).send({ status: 'approved', amount: 180 });
    await request(a.app).patch(`/api/admin/refunds/${refund.number}`).set(auth(a.admin)).send({ status: 'refunded', reference: 'xnd-refund-9' });
    const b = await server(db);
    const saved = (await request(b.app).get('/api/account/refunds').set(auth(b.customer))).body.items.find((r) => r.number === refund.number);
    expect(saved).toMatchObject({ status: 'refunded', approvedAmount: 180, reference: 'xnd-refund-9', requestedAmount: 180 });
    expect(saved.items).toEqual([{ productId: 'prd-006', name: 'Super Red Veiltail', quantity: 1, unitPrice: 180 }]);
  });

  it('opens only one refund request per order across two servers', async () => {
    const [a, b] = await Promise.all([server(db), server(db)]);
    const results = await Promise.all([ask(a), ask(b)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe('REFUND_OPEN');
  });

  it('keeps a review and its moderation; one review per product per customer', async () => {
    const [a, b] = await Promise.all([server(db), server(db)]);
    const review = { rating: 5, body: 'Lovely fish, arrived healthy and active.' };
    const results = await Promise.all([
      request(a.app).post('/api/products/super-red-veiltail-male/reviews').set(auth(a.customer)).send(review),
      request(b.app).post('/api/products/super-red-veiltail-male/reviews').set(auth(b.customer)).send(review),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const id = results.find((r) => r.status === 201).body.review.id;
    await request(a.app).patch(`/api/admin/reviews/${id}`).set(auth(a.admin)).send({ status: 'hidden', note: 'Test' });
    const c = await server(db);
    const saved = (await request(c.app).get('/api/admin/reviews').set(auth(c.admin))).body.items.find((r) => r.id === id);
    expect(saved).toMatchObject({ status: 'hidden', moderationNote: 'Test', rating: 5 });
  });

  it('keeps contact messages and their handled status', async () => {
    const a = await server(db);
    await request(a.app).post('/api/contact').send({ name: 'Juan', email: 'juan@mail.ph', subject: 'Shipping', message: 'Do you ship to Davao?' });
    const id = (await request(a.app).get('/api/admin/messages').set(auth(a.admin))).body.items[0].id;
    await request(a.app).patch(`/api/admin/messages/${id}`).set(auth(a.admin)).send({ status: 'handled' });
    const b = await server(db);
    const saved = (await request(b.app).get('/api/admin/messages').set(auth(b.admin))).body.items.find((m) => m.id === id);
    expect(saved).toMatchObject({ name: 'Juan', status: 'handled', handledBy: '00000000-0000-4000-8000-000000000002', handledAt: expect.any(String) });
  });
});

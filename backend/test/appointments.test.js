import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { asAdmin, asCustomer, makeApp, placeOrder } from './helpers.js';

// "Now" is Tuesday 1 Dec 2026, 10:00 in Manila (02:00 UTC).
const NOW = new Date('2026-12-01T02:00:00Z');
const manila = (date, time) => new Date(`${date}T${time}:00+08:00`).toISOString();
const auth = (t) => ({ Authorization: `Bearer ${t}` });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

async function setup() {
  const ctx = await makeApp();
  return { ...ctx, customer: await asCustomer(ctx.app), admin: await asAdmin(ctx.app) };
}
async function otherCustomer(app, name = 'other') {
  const res = await request(app).post('/api/auth/signup').send({ fullName: 'Other Person', username: name, email: `${name}@mail.com`, password: 'longenough1' });
  return res.body.token;
}
const book = (app, token, body) => request(app).post('/api/appointments').set(auth(token))
  .send({ type: 'consultation', startsAt: manila('2026-12-02', '10:00'), notes: 'Fin rot question', clientRequestId: crypto.randomUUID(), ...body });

async function paidOrderNumber(ctx) {
  const order = (await placeOrder(ctx.app, ctx.customer)).body.order;
  const pay = await request(ctx.app).post(`/api/account/orders/${order.number}/pay`).set(auth(ctx.customer));
  await request(ctx.app).post(`/api/payments/demo/${pay.body.payment.providerSessionId}/simulate`).set(auth(ctx.customer)).send({ outcome: 'paid' });
  return order.number;
}

describe('schedule', () => {
  it('publishes the appointment types and rules', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/appointments/settings');
    expect(res.body.types.consultation).toMatchObject({ label: 'Care consultation', durationMinutes: 60 });
    expect(res.body).toMatchObject({ bookingWindowDays: 30, changeCutoffHours: 12 });
  });

  it('lists hourly consultation slots for an open day', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-02');
    expect(res.body.slots.map((s) => s.time)).toEqual(['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']);
    expect(res.body.slots[0]).toMatchObject({ startsAt: manila('2026-12-02', '10:00'), available: true, remaining: 1 });
  });

  it('lists half-hour pickup slots with capacity 2', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/appointments/slots?type=pickup&date=2026-12-02');
    expect(res.body.slots).toHaveLength(16);
    expect(res.body.slots[1]).toMatchObject({ time: '10:30', remaining: 2 });
  });

  it('explains closed days, holidays, past days and days too far ahead', async () => {
    const { app } = await setup();
    const get = (date) => request(app).get(`/api/appointments/slots?type=consultation&date=${date}`);
    expect((await get('2026-12-06')).body).toMatchObject({ slots: [], closedReason: 'closed' });
    expect((await get('2026-12-25')).body).toMatchObject({ slots: [], closedReason: 'holiday' });
    expect((await get('2026-11-30')).body).toMatchObject({ slots: [], closedReason: 'past' });
    expect((await get('2027-01-15')).body).toMatchObject({ slots: [], closedReason: 'too_far' });
    expect((await get('12-02-2026')).status).toBe(400);
  });

  it('hides slots inside the minimum notice on the current day', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-01');
    expect(res.body.slots.filter((s) => s.available).map((s) => s.time)).toEqual(['12:00', '13:00', '14:00', '15:00', '16:00', '17:00']);
  });

  it('summarises the next days for a date picker', async () => {
    const { app } = await setup();
    const res = await request(app).get('/api/appointments/days?type=consultation&days=7');
    expect(res.body.days.map((d) => [d.date, d.open])).toEqual([
      ['2026-12-01', true], ['2026-12-02', true], ['2026-12-03', true], ['2026-12-04', true], ['2026-12-05', true], ['2026-12-06', false], ['2026-12-07', true],
    ]);
    expect(res.body.days[0].available).toBe(6);
    expect(res.body.days[1].available).toBe(8);
  });

  it('says whether an open day is booked up or out of time', async () => {
    const { app, customer } = await setup();
    vi.setSystemTime(new Date('2026-12-01T08:30:00Z')); // 16:30 Manila: the 17:00 slot is too soon
    const late = await request(app).get('/api/appointments/days?type=consultation&days=2');
    expect(late.body.days[0]).toMatchObject({ open: true, available: 0, unavailableReason: 'too_soon' });
    vi.setSystemTime(NOW);
    for (const time of ['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00', '17:00']) {
      await book(app, time === '10:00' ? customer : await otherCustomer(app, `u${time.slice(0, 2)}`), { startsAt: manila('2026-12-02', time) });
    }
    const full = await request(app).get('/api/appointments/days?type=consultation&days=2');
    expect(full.body.days[1]).toMatchObject({ available: 0, unavailableReason: 'full' });
  });
});

describe('booking', () => {
  it('books a consultation as a pending request', async () => {
    const { app, customer } = await setup();
    const res = await book(app, customer);
    expect(res.status).toBe(201);
    expect(res.body.appointment).toMatchObject({ number: 'AP-1002', type: 'consultation', status: 'pending', startsAt: manila('2026-12-02', '10:00'), endsAt: manila('2026-12-02', '11:00') });
    const mine = await request(app).get('/api/account/appointments').set(auth(customer));
    expect(mine.body.items.map((a) => a.number)).toEqual(['AP-1002', 'AP-1001']);
  });

  it('fills a slot at capacity and refuses the next booking', async () => {
    const { app, customer } = await setup();
    await book(app, customer);
    const other = await otherCustomer(app);
    const res = await book(app, other);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SLOT_FULL');
    const slots = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-02');
    expect(slots.body.slots[0]).toMatchObject({ available: false, remaining: 0 });
  });

  it('gives a contested last slot to exactly one person', async () => {
    const { app, customer } = await setup();
    const other = await otherCustomer(app);
    const [a, b] = await Promise.all([book(app, customer), book(app, other)]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('rejects times that are not on the schedule or too soon', async () => {
    const { app, customer } = await setup();
    for (const startsAt of [manila('2026-12-02', '10:15'), manila('2026-12-06', '10:00'), manila('2026-12-01', '11:00'), manila('2026-11-30', '10:00')]) {
      const res = await book(app, customer, { startsAt });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_SLOT');
    }
  });

  it('stops a customer double-booking the same time', async () => {
    const { app, customer } = await setup();
    const number = await paidOrderNumber({ app, customer });
    await book(app, customer, { type: 'pickup', orderNumber: number });
    const res = await book(app, customer, { type: 'pickup', startsAt: manila('2026-12-02', '10:00'), orderNumber: number });
    expect(res.status).toBe(409);
    const clash = await book(app, customer);
    expect(clash.body.error.code).toBe('ALREADY_BOOKED');
  });

  it('returns the same appointment for a repeated request', async () => {
    const { app, customer, store } = await setup();
    const clientRequestId = crypto.randomUUID();
    const a = await book(app, customer, { clientRequestId });
    const b = await book(app, customer, { clientRequestId });
    expect(b.status).toBe(200);
    expect(b.body.appointment.number).toBe(a.body.appointment.number);
    expect(store.appointments).toHaveLength(2);
  });

  it('requires a paid order of your own for pickup, one pickup per order', async () => {
    const ctx = await setup();
    const pickup = (body) => book(ctx.app, ctx.customer, { type: 'pickup', ...body });
    expect((await pickup({})).body.error.fields).toHaveProperty('orderNumber');
    const unpaid = (await placeOrder(ctx.app, ctx.customer)).body.order.number;
    expect((await pickup({ orderNumber: unpaid })).body.error.code).toBe('ORDER_NOT_READY');
    expect((await pickup({ orderNumber: 'BH-1001' })).body.error.code).toBe('ORDER_NOT_READY');
    const paid = await paidOrderNumber(ctx);
    expect((await pickup({ orderNumber: paid })).status).toBe(201);
    const again = await pickup({ orderNumber: paid, startsAt: manila('2026-12-03', '10:00') });
    expect(again.body.error.code).toBe('PICKUP_EXISTS');
    const other = await otherCustomer(ctx.app);
    const theirs = await book(ctx.app, other, { type: 'pickup', orderNumber: paid, startsAt: manila('2026-12-04', '10:00') });
    expect(theirs.status).toBe(404);
  });

  it('blocks admins and anonymous users from booking', async () => {
    const { app, admin } = await setup();
    expect((await request(app).post('/api/appointments').send({})).status).toBe(401);
    expect((await book(app, admin)).status).toBe(403);
  });
});

describe('changing an appointment', () => {
  it('cancels and frees the slot', async () => {
    const { app, customer } = await setup();
    const { appointment } = (await book(app, customer)).body;
    const res = await request(app).post(`/api/account/appointments/${appointment.number}/cancel`).set(auth(customer));
    expect(res.body.appointment.status).toBe('cancelled');
    const slots = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-02');
    expect(slots.body.slots[0].available).toBe(true);
  });

  it('refuses changes inside the cut-off', async () => {
    const { app, customer } = await setup();
    const { appointment } = (await book(app, customer, { startsAt: manila('2026-12-01', '17:00') })).body;
    const cancel = await request(app).post(`/api/account/appointments/${appointment.number}/cancel`).set(auth(customer));
    expect(cancel.status).toBe(409);
    expect(cancel.body.error.code).toBe('TOO_LATE');
  });

  it('reschedules to a free slot, back to pending, freeing the old one', async () => {
    const { app, customer, admin } = await setup();
    const { appointment } = (await book(app, customer)).body;
    await request(app).patch(`/api/admin/appointments/${appointment.number}/status`).set(auth(admin)).send({ status: 'approved' });
    const res = await request(app).post(`/api/account/appointments/${appointment.number}/reschedule`).set(auth(customer)).send({ startsAt: manila('2026-12-03', '14:00') });
    expect(res.body.appointment).toMatchObject({ status: 'pending', startsAt: manila('2026-12-03', '14:00') });
    const old = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-02');
    expect(old.body.slots[0].available).toBe(true);
  });

  it('refuses rescheduling into a full slot', async () => {
    const { app, customer } = await setup();
    const other = await otherCustomer(app);
    await book(app, other, { startsAt: manila('2026-12-03', '14:00') });
    const { appointment } = (await book(app, customer)).body;
    const res = await request(app).post(`/api/account/appointments/${appointment.number}/reschedule`).set(auth(customer)).send({ startsAt: manila('2026-12-03', '14:00') });
    expect(res.body.error.code).toBe('SLOT_FULL');
  });

  it("hides another customer's appointment", async () => {
    const { app, customer } = await setup();
    const { appointment } = (await book(app, customer)).body;
    const other = await otherCustomer(app);
    expect((await request(app).post(`/api/account/appointments/${appointment.number}/cancel`).set(auth(other))).status).toBe(404);
  });
});

describe('admin appointments', () => {
  it('approves, rejects with a reason, and completes only after the start', async () => {
    let { app, customer, admin } = await setup();
    const status = (n, body) => request(app).patch(`/api/admin/appointments/${n}/status`).set(auth(admin)).send(body);
    const a = (await book(app, customer)).body.appointment;
    expect((await status(a.number, { status: 'approved' })).body.appointment.status).toBe('approved');
    const early = await status(a.number, { status: 'completed' });
    expect(early.body.error.code).toBe('TOO_EARLY');
    vi.setSystemTime(new Date('2026-12-02T03:30:00Z'));
    // Login tokens last an hour, so log in again after jumping a day ahead.
    admin = await asAdmin(app);
    customer = await asCustomer(app);
    expect((await status(a.number, { status: 'completed' })).body.appointment.status).toBe('completed');

    const b = (await book(app, customer, { startsAt: manila('2026-12-04', '10:00') })).body.appointment;
    expect((await status(b.number, { status: 'rejected' })).body.error.fields).toHaveProperty('note');
    const rejected = await status(b.number, { status: 'rejected', note: 'Shop closed for inventory' });
    expect(rejected.body.appointment).toMatchObject({ status: 'rejected', adminNote: 'Shop closed for inventory' });
    expect((await status(b.number, { status: 'approved' })).status).toBe(409);
  });

  it('lists and filters appointments with the customer, and counts pending ones', async () => {
    const { app, customer, admin } = await setup();
    await book(app, customer);
    const list = await request(app).get('/api/admin/appointments?status=pending').set(auth(admin));
    expect(list.body.items).toEqual([expect.objectContaining({ number: 'AP-1002', customer: expect.objectContaining({ email: 'customer@bettahub.test' }) })]);
    const summary = await request(app).get('/api/admin/summary').set(auth(admin));
    expect(summary.body.pendingAppointments).toBe(1);
    expect((await request(app).get('/api/admin/appointments').set(auth(customer))).status).toBe(403);
  });

  it('updates hours, capacity and closed dates', async () => {
    const { app, admin } = await setup();
    const res = await request(app).put('/api/admin/appointment-settings').set(auth(admin)).send({
      types: { pickup: { durationMinutes: 30, capacity: 3 }, consultation: { durationMinutes: 60, capacity: 2 } },
      weeklyHours: { mon: [], tue: [{ start: '13:00', end: '17:00' }], wed: [{ start: '10:00', end: '12:00' }, { start: '14:00', end: '16:00' }], thu: [], fri: [], sat: [], sun: [] },
      closedDates: ['2026-12-24'],
      minNoticeHours: 2, changeCutoffHours: 12, bookingWindowDays: 14,
    });
    expect(res.status).toBe(200);
    const wed = await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-02');
    expect(wed.body.slots.map((s) => [s.time, s.remaining])).toEqual([['10:00', 2], ['11:00', 2], ['14:00', 2], ['15:00', 2]]);
    expect((await request(app).get('/api/appointments/slots?type=consultation&date=2026-12-07')).body.closedReason).toBe('closed');
  });

  it('rejects an invalid schedule', async () => {
    const { app, admin } = await setup();
    const res = await request(app).put('/api/admin/appointment-settings').set(auth(admin)).send({
      types: { pickup: { durationMinutes: 30, capacity: 0 }, consultation: { durationMinutes: 60, capacity: 1 } },
      weeklyHours: { mon: [{ start: '18:00', end: '10:00' }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
      closedDates: ['not-a-date'], minNoticeHours: 2, changeCutoffHours: 12, bookingWindowDays: 30,
    });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['closedDates.0', 'types.pickup.capacity', 'weeklyHours.mon.0']);
  });
});

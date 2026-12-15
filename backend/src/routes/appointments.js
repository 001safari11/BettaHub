import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';
import { ACTIVE, addDays, clashesForUser, findSlot, shopDate, slotsFor } from '../appointments/schedule.js';
import { appointmentChanged } from '../db/writes.js';

const TYPES = ['pickup', 'consultation'];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-02.');

const bookBody = z.object({
  type: z.enum(TYPES, { error: 'Choose an appointment type.' }),
  startsAt: z.string().min(1, 'Choose a time.'),
  orderNumber: z.string().trim().max(20).optional(),
  notes: z.string().trim().max(500).default(''),
  clientRequestId: z.uuid(),
});

// Admin status changes. Completing is only possible once the visit has started.
const NEXT = {
  pending: ['approved', 'rejected', 'cancelled'],
  approved: ['completed', 'cancelled'],
  rejected: [],
  cancelled: [],
  completed: [],
};

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour time like 09:30.');
const range = z.object({ start: hhmm, end: hhmm }).refine((r) => r.start < r.end, 'Opening must be before closing.');
const settingsBody = z.object({
  types: z.object(Object.fromEntries(TYPES.map((t) => [t, z.object({
    durationMinutes: z.number().int().min(15).max(240),
    capacity: z.number().int().min(1, 'At least 1 booking per slot.').max(20),
  })]))),
  weeklyHours: z.object(Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, z.array(range).max(4)]))),
  closedDates: z.array(isoDate).max(200),
  minNoticeHours: z.number().int().min(0).max(168),
  changeCutoffHours: z.number().int().min(0).max(168),
  bookingWindowDays: z.number().int().min(1).max(180),
});

function nextNumber(list) {
  const max = list.reduce((m, a) => Math.max(m, Number(a.number.replace(/\D/g, '')) || 0), 1000);
  return `AP-${max + 1}`;
}

function publicAppointment(store, a, withCustomer = false) {
  const order = a.orderId ? store.orders.find((o) => o.id === a.orderId) : null;
  const { userId: _u, clientRequestId: _c, ...rest } = a;
  const out = { ...rest, label: store.appointmentSettings.types[a.type]?.label ?? a.type, orderNumber: order?.number ?? null };
  if (withCustomer) {
    const u = store.users.find((x) => x.id === a.userId);
    out.customer = u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
  }
  return out;
}

export function appointmentsRouter(store, config, writes, alertShop = () => {}) {
  const router = Router();
  const settings = () => store.appointmentSettings;
  const now = () => new Date();

  const slotError = (slot) => {
    if (!slot || !slot.available && slot.remaining > 0) {
      return new AppError(409, 'INVALID_SLOT', 'That time is not available for booking. Pick another slot.');
    }
    if (slot.remaining === 0) return new AppError(409, 'SLOT_FULL', 'Someone just booked that slot. Pick another time.');
    return null;
  };

  // Public schedule
  router.get('/appointments/settings', (_req, res) => {
    const { types, bookingWindowDays, minNoticeHours, changeCutoffHours, timezone } = settings();
    res.json({ types, bookingWindowDays, minNoticeHours, changeCutoffHours, timezone });
  });

  router.get('/appointments/slots', (req, res) => {
    const q = parse(z.object({ type: z.enum(TYPES), date: isoDate }), req.query);
    res.json({ date: q.date, type: q.type, ...slotsFor(q.date, q.type, settings(), store.appointments, now()) });
  });

  router.get('/appointments/days', (req, res) => {
    const q = parse(z.object({ type: z.enum(TYPES), days: z.coerce.number().int().min(1).max(60).default(14) }), req.query);
    const start = shopDate(now(), settings());
    const days = Array.from({ length: q.days }, (_, i) => {
      const date = addDays(start, i);
      const { slots, closedReason: reason } = slotsFor(date, q.type, settings(), store.appointments, now());
      const available = slots.filter((s) => s.available).length;
      // Open days with nothing left say why: every place taken, or the remaining times are too soon.
      const unavailableReason = reason || available > 0 ? null : slots.some((s) => s.remaining > 0) ? 'too_soon' : 'full';
      return { date, open: !reason, closedReason: reason, unavailableReason, available };
    });
    res.json({ type: q.type, days });
  });

  // Customer booking
  const customer = [requireAuth(config), requireRole('customer')];

  router.post('/appointments', ...customer, async (req, res) => {
    const body = parse(bookBody, req.body);
    const existing = store.appointments.find((a) => a.userId === req.user.id && a.clientRequestId === body.clientRequestId);
    if (existing) return res.json({ appointment: publicAppointment(store, existing) });

    let order = null;
    if (body.type === 'pickup') {
      if (!body.orderNumber) throw new AppError(400, 'VALIDATION', 'Choose the order you are picking up.', { orderNumber: 'Choose an order.' });
      order = store.orders.find((o) => o.number === body.orderNumber && o.userId === req.user.id);
      if (!order) throw new AppError(404, 'NOT_FOUND', 'We could not find that order in your account.');
      if (order.paymentStatus !== 'paid' || order.status !== 'processing') {
        throw new AppError(409, 'ORDER_NOT_READY', 'Only paid orders that have not shipped can be picked up.');
      }
      if (store.appointments.some((a) => a.orderId === order.id && ACTIVE.has(a.status))) {
        throw new AppError(409, 'PICKUP_EXISTS', 'This order already has a pickup appointment. Reschedule that one instead.');
      }
    }

    // A quick check here for a friendly answer; writes.placeAppointment re-checks under a lock,
    // which is what stops two requests (or two servers) taking the last place.
    const slot = findSlot(body.startsAt, body.type, settings(), store.appointments, now());
    const err = slotError(slot);
    if (err) throw err;
    if (clashesForUser(store.appointments, req.user.id, slot)) {
      throw new AppError(409, 'ALREADY_BOOKED', 'You already have an appointment at that time.');
    }

    const at = new Date().toISOString();
    const appointment = {
      id: `apt-${randomUUID()}`,
      number: nextNumber(store.appointments),
      userId: req.user.id,
      clientRequestId: body.clientRequestId,
      type: body.type,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      status: 'pending',
      orderId: order?.id ?? null,
      notes: body.notes,
      adminNote: null,
      history: [{ status: 'pending', at }],
      createdAt: at,
    };
    const saved = await writes.placeAppointment(appointment, settings().types[body.type].capacity);
    if (saved.existing) {
      if (!store.appointments.some((x) => x.id === saved.existing.id)) store.appointments.push(saved.existing);
      return res.json({ appointment: publicAppointment(store, saved.existing) });
    }
    appointment.number = saved.number ?? appointment.number;
    store.appointments.push(appointment);
    alertShop('appointment', appointment);
    res.status(201).json({ appointment: publicAppointment(store, appointment) });
  });

  router.get('/account/appointments', requireAuth(config), (req, res) => {
    const items = store.appointments
      .filter((a) => a.userId === req.user.id)
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt))
      .map((a) => publicAppointment(store, a));
    res.json({ items });
  });

  const ownChangeable = (req) => {
    const a = store.appointments.find((x) => x.number === req.params.number && x.userId === req.user.id);
    if (!a) throw new AppError(404, 'NOT_FOUND', 'We could not find that appointment in your account.');
    if (!ACTIVE.has(a.status)) throw new AppError(409, 'NOT_CHANGEABLE', `This appointment is ${a.status} and can't be changed.`);
    const hoursLeft = (new Date(a.startsAt) - now()) / 3_600_000;
    if (hoursLeft < settings().changeCutoffHours) {
      throw new AppError(409, 'TOO_LATE', `Appointments can only be changed up to ${settings().changeCutoffHours} hours before. Please contact us instead.`);
    }
    return a;
  };

  /** Saves the change (only if nobody changed the appointment meanwhile), then updates memory. */
  const change = async (a, changes, entry) => {
    const next = { ...a, ...changes };
    if (!(await writes.updateAppointment(next, entry, a, settings().types[a.type].capacity))) throw appointmentChanged();
    Object.assign(a, changes);
    a.history.push(entry);
  };

  router.post('/account/appointments/:number/cancel', requireAuth(config), async (req, res) => {
    const a = ownChangeable(req);
    await change(a, { status: 'cancelled' }, { status: 'cancelled', at: new Date().toISOString(), by: req.user.id });
    res.json({ appointment: publicAppointment(store, a) });
  });

  router.post('/account/appointments/:number/reschedule', requireAuth(config), async (req, res) => {
    const a = ownChangeable(req);
    const { startsAt } = parse(z.object({ startsAt: z.string().min(1, 'Choose a time.') }), req.body);
    const slot = findSlot(startsAt, a.type, settings(), store.appointments, now(), a.id);
    const err = slotError(slot);
    if (err) throw err;
    if (clashesForUser(store.appointments, req.user.id, slot, a.id)) {
      throw new AppError(409, 'ALREADY_BOOKED', 'You already have an appointment at that time.');
    }
    await change(a, { startsAt: slot.startsAt, endsAt: slot.endsAt, status: 'pending' },
      { status: 'pending', at: new Date().toISOString(), by: req.user.id, note: 'Rescheduled by customer' });
    res.json({ appointment: publicAppointment(store, a) });
  });

  // Admin
  const admin = [requireAuth(config), requireRole('admin')];

  router.get('/admin/appointments', ...admin, (req, res) => {
    const q = parse(z.object({
      status: z.string().max(20).optional(),
      type: z.string().max(20).optional(),
      from: isoDate.optional(),
      search: z.string().trim().max(80).optional(),
    }), req.query);
    const term = q.search?.toLowerCase();
    const items = store.appointments
      .filter((a) => (!q.status || a.status === q.status) && (!q.type || a.type === q.type))
      .filter((a) => !q.from || shopDate(new Date(a.startsAt), settings()) >= q.from)
      .map((a) => publicAppointment(store, a, true))
      .filter((a) => !term || [a.number, a.customer?.fullName, a.customer?.email, a.orderNumber].some((v) => v?.toLowerCase().includes(term)))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    res.json({ items, total: items.length });
  });

  router.patch('/admin/appointments/:number/status', ...admin, async (req, res) => {
    const a = store.appointments.find((x) => x.number === req.params.number);
    if (!a) throw new AppError(404, 'NOT_FOUND', 'No appointment with that number.');
    const body = parse(z.object({ status: z.enum(Object.keys(NEXT)), note: z.string().trim().max(500).optional() }), req.body);
    if (!NEXT[a.status].includes(body.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `A ${a.status} appointment can't become ${body.status}.`, undefined, { allowed: NEXT[a.status] });
    }
    if (body.status === 'rejected' && !body.note) {
      throw new AppError(400, 'VALIDATION', 'Tell the customer why the request is declined.', { note: 'Enter a reason.' });
    }
    if (body.status === 'completed' && new Date(a.startsAt) > now()) {
      throw new AppError(409, 'TOO_EARLY', "This appointment hasn't started yet.");
    }
    await change(a, { status: body.status, ...(body.note && { adminNote: body.note }) },
      { status: body.status, at: new Date().toISOString(), by: req.user.id, ...(body.note && { note: body.note }) });
    res.json({ appointment: publicAppointment(store, a, true) });
  });

  router.get('/admin/appointment-settings', ...admin, (_req, res) => res.json({ settings: settings() }));

  router.put('/admin/appointment-settings', ...admin, async (req, res) => {
    const body = parse(settingsBody, req.body);
    const current = settings();
    const next = {
      ...current,
      ...body,
      types: Object.fromEntries(TYPES.map((t) => [t, { ...current.types[t], ...body.types[t] }])),
      closedDates: [...new Set(body.closedDates)].sort(),
    };
    await writes.saveAppointmentSettings(next);
    store.appointmentSettings = next;
    res.json({ settings: store.appointmentSettings, note: 'Existing appointments keep their times.' });
  });

  return router;
}


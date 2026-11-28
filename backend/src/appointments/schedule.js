// Slot arithmetic for the shop's schedule. The shop runs on Manila time
// (UTC+8, no daylight saving), so a fixed offset is exact.

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const ACTIVE = new Set(['pending', 'approved']);
const MIN = 60_000;

const offsetMs = (settings) => settings.utcOffsetMinutes * MIN;

/** "YYYY-MM-DD" of an instant, in shop time. */
export function shopDate(instant, settings) {
  return new Date(instant.getTime() + offsetMs(settings)).toISOString().slice(0, 10);
}

/** The instant for a shop-time date and "HH:MM". */
export function shopInstant(date, time, settings) {
  return new Date(Date.parse(`${date}T${time}:00Z`) - offsetMs(settings));
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const toHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function addDays(date, n) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Why a date has no slots, or null when it is bookable in principle. */
export function closedReason(date, settings, now) {
  const today = shopDate(now, settings);
  if (date < today) return 'past';
  if (date > addDays(today, settings.bookingWindowDays)) return 'too_far';
  if (settings.closedDates.includes(date)) return 'holiday';
  const weekday = DAY_KEYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  if (!settings.weeklyHours[weekday]?.length) return 'closed';
  return null;
}

const overlaps = (a, b) => new Date(a.startsAt) < new Date(b.endsAt) && new Date(b.startsAt) < new Date(a.endsAt);

/** Appointments still holding a place (pending or approved) of one type at one start. */
export function bookedAt(appointments, type, startsAt, excludeId) {
  return appointments.filter((a) => a.type === type && a.startsAt === startsAt && ACTIVE.has(a.status) && a.id !== excludeId).length;
}

export function clashesForUser(appointments, userId, range, excludeId) {
  return appointments.some((a) => a.userId === userId && a.id !== excludeId && ACTIVE.has(a.status) && overlaps(a, range));
}

/** Every slot of a type on a date, with how many places remain. */
export function slotsFor(date, type, settings, appointments, now, excludeId) {
  const reason = closedReason(date, settings, now);
  if (reason) return { slots: [], closedReason: reason };
  const { durationMinutes, capacity } = settings.types[type];
  const weekday = DAY_KEYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  const earliest = now.getTime() + settings.minNoticeHours * 60 * MIN;
  const slots = [];
  for (const range of settings.weeklyHours[weekday]) {
    for (let m = toMinutes(range.start); m + durationMinutes <= toMinutes(range.end); m += durationMinutes) {
      const start = shopInstant(date, toHHMM(m), settings);
      const startsAt = start.toISOString();
      const remaining = Math.max(0, capacity - bookedAt(appointments, type, startsAt, excludeId));
      slots.push({
        time: toHHMM(m),
        startsAt,
        endsAt: new Date(start.getTime() + durationMinutes * MIN).toISOString(),
        remaining,
        available: remaining > 0 && start.getTime() >= earliest,
      });
    }
  }
  return { slots, closedReason: null };
}

/** Find the slot that starts exactly at `startsAt`, or null if it is not on the schedule. */
export function findSlot(startsAt, type, settings, appointments, now, excludeId) {
  const instant = new Date(startsAt);
  if (Number.isNaN(instant.getTime())) return null;
  const { slots } = slotsFor(shopDate(instant, settings), type, settings, appointments, now, excludeId);
  return slots.find((s) => s.startsAt === instant.toISOString()) ?? null;
}

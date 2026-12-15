import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';

const ONLINE_MS = 150_000; // the site checks in every 60 s while a page is open
const SEEN_EVERY_MS = 5 * 60_000; // how often a customer's "last seen" is written
export const KEEP_DAYS = 90;
export const shopDay = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

const visitBody = z.object({
  visitorId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  path: z.string().startsWith('/').max(200),
  beat: z.boolean().default(false),
});

/**
 * Visitors: every open page checks in (POST /visit) with a random browser id, so the admin can see who is on the site
 * now, how many came each day, and when each customer was last here. The shop's own staff are not counted.
 */
export function visitsRouter(store, config, writes) {
  const router = Router();
  const online = (store.online ??= new Map()); // visitorId -> { userId, path, at }

  router.post('/visit', async (req, res) => {
    const body = parse(visitBody, req.body);
    let user = null;
    const token = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
    if (token) try { const c = jwt.verify(token, config.jwtSecret); user = { id: c.sub, role: c.role }; } catch { /* an expired login counts as a guest */ }
    if (user && user.role !== 'customer') return res.status(204).end();
    const now = new Date(), at = now.toISOString();
    online.set(body.visitorId, { userId: user?.id ?? null, path: body.path, at });
    if (user) {
      const u = store.users.find((x) => x.id === user.id);
      if (u && (!u.lastSeenAt || now - Date.parse(u.lastSeenAt) > SEEN_EVERY_MS)) { u.lastSeenAt = at; await writes.touchUser(u.id, at); }
      else if (u) u.lastSeenAt = at;
    }
    if (!body.beat) {
      const day = shopDay(now), key = `${day}|${body.visitorId}`;
      const v = store.visits.get(key) ?? { day, visitorId: body.visitorId, userId: null, views: 0 };
      Object.assign(v, { userId: user?.id ?? v.userId, views: v.views + 1, lastPath: body.path, lastAt: at });
      store.visits.set(key, v);
      await writes.recordVisit(v);
    }
    res.status(204).end();
  });

  router.get('/admin/visitors', requireAuth(config), requireRole('admin'), (_req, res) => {
    const cutoff = Date.now() - ONLINE_MS;
    for (const [id, v] of online) if (Date.parse(v.at) < cutoff) online.delete(id);
    const now = [...online.values()].sort((a, b) => b.at.localeCompare(a.at)).map((v) => {
      const u = v.userId && store.users.find((x) => x.id === v.userId);
      return { name: u?.fullName ?? null, email: u?.email ?? null, path: v.path, at: v.at };
    });
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const day = shopDay(new Date(Date.now() - i * 864e5));
      const rows = [...store.visits.values()].filter((v) => v.day === day);
      days.push({ day, visitors: rows.length, views: rows.reduce((s, v) => s + v.views, 0), customers: new Set(rows.map((v) => v.userId).filter(Boolean)).size });
    }
    res.json({ online: now, today: days.at(-1), days });
  });

  return router;
}

export const isOnline = (store, userId) => [...(store.online?.values() ?? [])].some((v) => v.userId === userId && Date.parse(v.at) >= Date.now() - ONLINE_MS);

/** Visits older than KEEP_DAYS are deleted. */
export async function dropOldVisits(store, writes, now = new Date()) {
  const oldest = shopDay(new Date(now - KEEP_DAYS * 864e5));
  for (const [k, v] of store.visits) if (v.day < oldest) store.visits.delete(k);
  await writes.dropVisits(oldest);
}

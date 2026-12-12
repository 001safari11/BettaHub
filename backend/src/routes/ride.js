import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';

const ON_THE_WAY = ['shipped', 'out_for_delivery'];
// A position older than this is no longer "live": the rider closed the page or lost signal.
export const LIVE_FOR_MS = 10 * 60 * 1000;

const positionBody = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(100_000).optional(),
});

/** The rider's position, for the buyer, while it is fresh and the parcel is on its way. */
export function livePosition(o, now = Date.now()) {
  const p = o.livePosition;
  return p && ON_THE_WAY.includes(o.status) && now - Date.parse(p.at) < LIVE_FOR_MS ? p : null;
}

/**
 * Live tracking from the phone of whoever delivers: the shop makes a private link for an
 * order, the rider opens it and their phone sends its GPS position; the buyer's map follows it.
 * Positions live in memory only: they matter for minutes, and a restart just waits for the next one.
 */
export function rideRouter(store, config) {
  const router = Router();
  // A key of its own, so a rider link can never pass as a login.
  const key = `${config.jwtSecret}:ride`;

  const findByToken = (token) => {
    let claims;
    try {
      claims = jwt.verify(token, key);
    } catch {
      throw new AppError(401, 'LINK_EXPIRED', 'This tracking link has expired. Ask the shop for a new one.');
    }
    const order = store.orders.find((o) => o.id === claims.order);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'That order no longer exists.');
    return order;
  };

  router.post('/admin/orders/:number/ride-link', requireAuth(config), requireRole('admin'), (req, res) => {
    const order = store.orders.find((o) => o.number === req.params.number);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'No order with that number.');
    if (!ON_THE_WAY.includes(order.status)) throw new AppError(409, 'INVALID_TRANSITION', 'Mark the order shipped first.');
    res.json({ token: jwt.sign({ order: order.id }, key, { expiresIn: '3d' }) });
  });

  // What the rider needs to deliver it. Once delivered or cancelled the link may still be valid for days, so the buyer's address goes away.
  router.get('/ride/:token', (req, res) => {
    const o = findByToken(req.params.token);
    const onTheWay = ON_THE_WAY.includes(o.status);
    res.json({ order: { number: o.number, status: o.status, shippingAddress: onTheWay ? o.shippingAddress : null, live: livePosition(o) } });
  });

  router.post('/ride/:token/position', (req, res) => {
    const order = findByToken(req.params.token);
    if (!ON_THE_WAY.includes(order.status)) throw new AppError(409, 'NOT_ON_THE_WAY', 'This order is no longer on its way, so tracking has stopped.');
    const { lat, lon, accuracy } = parse(positionBody, req.body);
    order.livePosition = { lat, lon, accuracy: accuracy ?? null, at: new Date().toISOString() };
    res.json({ ok: true });
  });

  return router;
}

import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { errorHandler, notFound } from './errors.js';
import { createMailer } from './mail/mailer.js';
import { createOrderNotifier } from './mail/orderEmails.js';
import { createWrites } from './db/writes.js';
import { pageMeta, robotsTxt, sitemapXml, withPageMeta } from './pageMeta.js';
import { catalogRouter } from './routes/catalog.js';
import { cartRouter } from './routes/cart.js';
import { authRouter } from './routes/auth.js';
import { accountRouter } from './routes/account.js';
import { profileRouter } from './routes/profile.js';
import { contentRouter } from './routes/content.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { expireUnpaidOrders } from './payments/settle.js';
import { remindReviews } from './mail/reviewReminders.js';
import { chatsRouter, dropOldChatFiles } from './routes/chats.js';
import { createFishAnnouncer, fishAlertsRouter } from './routes/fishAlerts.js';
import { dropOldVisits, visitsRouter } from './routes/visits.js';
import { createShopAlerts } from './mail/shopAlerts.js';
import { adminRouter } from './routes/admin.js';
import { appointmentsRouter } from './routes/appointments.js';
import { refundsRouter } from './routes/refunds.js';
import { reviewsRouter } from './routes/reviews.js';
import { chatRouter } from './routes/chat.js';
import { rideRouter } from './routes/ride.js';
import { backupRouter } from './routes/backup.js';
import { syncCourierScans } from './tracking/courierTracking.js';

/** `db` is optional: with it, accounts are stored in Postgres; without it, everything is in-memory mock data. */
export function createApp({ store, db, config, payments, mailer = createMailer(), writes = createWrites(db), courierTracking = null }) {
  const notifyOrder = createOrderNotifier(store, mailer, config.appUrl);
  const alertShop = createShopAlerts(store, mailer, config.appUrl);
  if (config.unpaidOrderHours > 0) {
    // Hourly sweep; unref() so it never keeps the process alive on its own.
    const sweep = () => expireUnpaidOrders(store, writes, notifyOrder, { maxAgeMs: config.unpaidOrderHours * 3600_000 })
      .then((n) => n && console.log(`[orders] cancelled ${n} order(s) unpaid after ${config.unpaidOrderHours} h; their items are back on sale`))
      .catch((err) => console.error(`[orders] unpaid-order sweep failed: ${err.message}`));
    setInterval(sweep, 3600_000).unref();
    setTimeout(sweep, 60_000).unref(); // soon after a start too, since free hosting restarts often
  }
  // Once an hour: a review reminder for orders delivered a few days ago (see reviewReminders.js).
  const remind = () => remindReviews(store, writes, notifyOrder)
    .then((n) => n && console.log(`[mail] sent ${n} review reminder(s)`))
    .catch((err) => console.error(`[mail] review reminders failed: ${err.message}`));
  setInterval(remind, 3600_000).unref();
  setTimeout(remind, 90_000).unref();
  // Daily: chat photos and videos older than 90 days are deleted (the free database holds 500 MB).
  const prune = () => dropOldChatFiles(store, writes)
    .then((n) => n && console.log(`[chat] deleted ${n} old chat file(s)`))
    .catch((err) => console.error(`[chat] old file cleanup failed: ${err.message}`));
  setInterval(prune, 24 * 3600_000).unref();
  setInterval(() => dropOldVisits(store, writes).catch((err) => console.error(`[visits] cleanup failed: ${err.message}`)), 24 * 3600_000).unref();
  setTimeout(prune, 120_000).unref();
  if (courierTracking) {
    // J&T and LBC scans every 10 minutes, so the buyer's map follows the parcel without anyone typing.
    const sync = () => syncCourierScans(store, courierTracking)
      .catch((err) => console.error(`[tracking] courier sync failed: ${err.message}`));
    setInterval(sync, 10 * 60_000).unref();
    setTimeout(sync, 30_000).unref();
  }
  const app = express();
  app.disable('x-powered-by');
  // On Render every request arrives through its proxy; trust that one hop so rate limits count each visitor, not the proxy.
  if (process.env.RENDER) app.set('trust proxy', 1);
  // The order page's parcel map: OpenStreetMap tiles, and its place search for the shop and the buyer's city.
  // Facebook's JS SDK (automatic sign-in for returning customers): its script, its hidden login-status frame and its calls.
  app.use(helmet({ contentSecurityPolicy: { directives: {
    'script-src': ["'self'", 'https://connect.facebook.net'],
    'frame-src': ["'self'", 'https://www.facebook.com', 'https://web.facebook.com', 'https://staticxx.facebook.com'],
    'media-src': ["'self'", 'blob:'], // chat videos, fetched with the login token then played from a blob
    'img-src': ["'self'", 'data:', 'blob:', 'https://tile.openstreetmap.org', 'https://www.facebook.com'],
    'connect-src': ["'self'", 'https://nominatim.openstreetmap.org', 'https://graph.facebook.com', 'https://www.facebook.com', 'https://connect.facebook.net'],
  } } }));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  if (config.rateLimit !== false && process.env.NODE_ENV !== 'test') {
    app.use(['/api/auth/login', '/api/auth/password', '/api/auth/facebook/token'], rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }));
    app.use('/api/visit', rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false }));
    app.use('/api/account/chat', rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false })); // counts the 8-second refresh too
    app.use('/api/chat', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
    app.use('/api/new-fish-alerts', rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }));
    app.use('/api/site-rating', rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false }));
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', dataSource: db ? 'postgres (accounts, catalog, orders, payments) + mock' : 'mock', payments: payments.mode, mail: mailer.mode }));
  app.use('/api',
    catalogRouter(store),
    cartRouter(store),
    authRouter(store, config, db, mailer),
    ordersRouter(store, config, writes, { notifyOrder, alertShop }),
    paymentsRouter(store, config, payments, writes, notifyOrder),
    accountRouter(store, config, { payments: payments.mode === 'xendit' ? (payments.live ? 'live' : 'test') : payments.mode, mail: mailer.mode }),
    profileRouter(store, config, writes),
    adminRouter(store, config, writes, notifyOrder, createFishAnnouncer(store, writes, mailer, config.appUrl)),
    fishAlertsRouter(store, writes),
    appointmentsRouter(store, config, writes, alertShop),
    refundsRouter(store, config, writes, alertShop),
    reviewsRouter(store, config, writes),
    chatRouter(store, payments),
    chatsRouter(store, config, writes, { alertShop, mailer, appUrl: config.appUrl }),
    visitsRouter(store, config, writes),
    rideRouter(store, config),
    backupRouter(config, db),
    contentRouter(store, writes, alertShop));

  // In production the API also serves the built frontend, so the site and its API share one
  // address: the httpOnly refresh cookie (path /api/auth) then works without cross-site rules.
  if (config.staticDir) {
    // Built files have hashed names, so they can be cached for good; a missing one is a plain 404.
    app.use('/assets', express.static(path.join(config.staticDir, 'assets'), { immutable: true, maxAge: '1y' }), notFound);
    app.use(express.static(config.staticDir, { index: false }));
    app.get('/robots.txt', (_req, res) => res.type('text/plain').send(robotsTxt(config.appUrl)));
    app.get('/sitemap.xml', (_req, res) => res.set('Cache-Control', 'public, max-age=3600').type('application/xml').send(sitemapXml(store, config.appUrl)));
    let indexHtml; // read once: it only changes with a new deploy, which restarts the server
    // Any other page address (/shop/…, /account/…) loads the app, which routes in the browser,
    // with that page's own title and link-preview tags for Facebook and Messenger.
    app.get(/^(?!\/api\/).*/, (req, res, next) => {
      if (!req.accepts('html')) return next();
      indexHtml ??= fs.readFileSync(path.join(config.staticDir, 'index.html'), 'utf8');
      res.set('Cache-Control', 'no-cache').type('html').send(withPageMeta(indexHtml, pageMeta(store, req.path, config.appUrl)));
    });
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

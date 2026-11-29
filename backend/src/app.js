import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { errorHandler, notFound } from './errors.js';
import { createMailer } from './mail/mailer.js';
import { createWrites } from './db/writes.js';
import { catalogRouter } from './routes/catalog.js';
import { cartRouter } from './routes/cart.js';
import { authRouter } from './routes/auth.js';
import { accountRouter } from './routes/account.js';
import { profileRouter } from './routes/profile.js';
import { contentRouter } from './routes/content.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { adminRouter } from './routes/admin.js';
import { appointmentsRouter } from './routes/appointments.js';
import { refundsRouter } from './routes/refunds.js';
import { reviewsRouter } from './routes/reviews.js';
import { chatRouter } from './routes/chat.js';

/** `db` is optional: with it, accounts are stored in Postgres; without it, everything is in-memory mock data. */
export function createApp({ store, db, config, payments, mailer = createMailer(), writes = createWrites(db) }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  if (config.rateLimit !== false && process.env.NODE_ENV !== 'test') {
    app.use(['/api/auth/login', '/api/auth/password'], rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }));
    app.use('/api/chat', rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }));
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', dataSource: db ? 'postgres (accounts, catalog, orders, payments) + mock' : 'mock', payments: payments.mode, mail: mailer.mode }));
  app.use('/api',
    catalogRouter(store),
    cartRouter(store),
    authRouter(store, config, db, mailer),
    ordersRouter(store, config, writes),
    paymentsRouter(store, config, payments, writes),
    accountRouter(store, config),
    profileRouter(store, config, writes),
    adminRouter(store, config, writes),
    appointmentsRouter(store, config, writes),
    refundsRouter(store, config, writes),
    reviewsRouter(store, config, writes),
    chatRouter(store),
    contentRouter(store, writes));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { errorHandler, notFound } from './errors.js';
import { catalogRouter } from './routes/catalog.js';
import { cartRouter } from './routes/cart.js';
import { authRouter } from './routes/auth.js';
import { accountRouter } from './routes/account.js';
import { contentRouter } from './routes/content.js';
import { ordersRouter } from './routes/orders.js';
import { paymentsRouter } from './routes/payments.js';
import { adminRouter } from './routes/admin.js';
import { appointmentsRouter } from './routes/appointments.js';
import { refundsRouter } from './routes/refunds.js';
import { reviewsRouter } from './routes/reviews.js';

export function createApp({ store, config, payments }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));

  if (config.rateLimit !== false && process.env.NODE_ENV !== 'test') {
    app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false }));
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', dataSource: 'mock', payments: payments.mode }));
  app.use('/api',
    catalogRouter(store),
    cartRouter(store),
    authRouter(store, config),
    ordersRouter(store, config),
    paymentsRouter(store, config, payments),
    accountRouter(store, config),
    adminRouter(store, config),
    appointmentsRouter(store, config),
    refundsRouter(store, config),
    reviewsRouter(store, config),
    contentRouter(store));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

import 'dotenv/config';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';
import { createPgDb } from './db/pg.js';
import { loadUsers } from './db/users.js';
import { createPaymentProvider, loadPaymentConfig } from './payments/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const isProd = env.NODE_ENV === 'production';

let jwtSecret = env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  if (isProd) throw new Error('JWT_SECRET must be set to at least 32 characters in production.');
  jwtSecret = randomBytes(32).toString('hex');
  console.warn('[config] JWT_SECRET not set: using a random dev secret. Logins reset when the server restarts.');
}

const appUrl = (env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const paymentConfig = loadPaymentConfig(env);

const config = {
  jwtSecret,
  appUrl,
  corsOrigins: (env.CORS_ORIGINS ?? appUrl).split(',').map((s) => s.trim()),
  paymentExpiryMinutes: Number(env.PAYMENT_EXPIRY_MINUTES ?? 60),
  xenditWebhookToken: paymentConfig.webhookToken,
};

const mockDir = path.resolve(here, env.MOCK_DIR ?? '../../mock');
const payments = createPaymentProvider(paymentConfig, { appUrl });
const store = createMockStore(mockDir);
let db;
if (env.DATABASE_URL) {
  db = createPgDb(env.DATABASE_URL);
  // Demo accounts are seeded only outside production, and only into an empty users table.
  await loadUsers(db, store, { seedDemo: !isProd });
}
const app = createApp({ store, db, config, payments });
const port = Number(env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`BettaHub API on http://localhost:${port} (data: ${db ? 'accounts in Postgres, the rest' : 'mock files'} in ${mockDir})`);
  if (!db) console.log('[data] DATABASE_URL not set: accounts are in memory and reset on restart.');
  console.log(paymentConfig.mode === 'xendit'
    ? '[payments] Xendit test mode: Payment Sessions'
    : '[payments] DEMO mode: no XENDIT_SECRET_KEY, payments are simulated on /pay/demo');
});

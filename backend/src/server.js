import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';
import { PGlite } from '@electric-sql/pglite';
import { createPgDb, createPgliteDb } from './db/pg.js';
import { runMigrations } from './db/migrate.js';
import { createMailer } from './mail/mailer.js';
import { loadUsers } from './db/users.js';
import { createPaymentProvider, loadPaymentConfig } from './payments/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
const isProd = env.NODE_ENV === 'production';

function secret(name, effect) {
  const value = env[name];
  if (value && value.length >= 32) return value;
  if (isProd) throw new Error(`${name} must be set to at least 32 characters in production.`);
  console.warn(`[config] ${name} not set: using a random dev secret. ${effect}`);
  return randomBytes(32).toString('hex');
}
const jwtSecret = secret('JWT_SECRET', 'Logins reset when the server restarts.');
const otpSecret = secret('OTP_SECRET', 'Password reset codes stop working when the server restarts.');

const appUrl = (env.APP_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const paymentConfig = loadPaymentConfig(env);

const config = {
  jwtSecret,
  otpSecret,
  cookieSecure: isProd,
  appUrl,
  corsOrigins: (env.CORS_ORIGINS ?? appUrl).split(',').map((s) => s.trim()),
  paymentExpiryMinutes: Number(env.PAYMENT_EXPIRY_MINUTES ?? 60),
  xenditWebhookToken: paymentConfig.webhookToken,
};

const mockDir = path.resolve(here, env.MOCK_DIR ?? '../../mock');
const payments = createPaymentProvider(paymentConfig, { appUrl });
const store = createMockStore(mockDir);
let db;
let dbLabel;
if (env.DATABASE_URL) {
  db = createPgDb(env.DATABASE_URL);
  dbLabel = `Postgres at ${new URL(env.DATABASE_URL).hostname} (run npm run migrate after pulling new migrations)`;
} else if (!isProd) {
  // No Supabase yet: a real Postgres engine (PGlite) stored on disk, migrated on every start.
  const dataDir = path.resolve(here, '../.data/pglite');
  fs.mkdirSync(dataDir, { recursive: true });
  db = createPgliteDb(new PGlite(dataDir));
  await runMigrations(db, path.resolve(here, '../migrations'));
  dbLabel = `local PGlite in ${dataDir}`;
}
// Demo accounts are seeded only outside production, and only into an empty users table.
if (db) await loadUsers(db, store, { seedDemo: !isProd });
const mailer = createMailer({ brevoApiKey: env.BREVO_API_KEY, mailFrom: env.MAIL_FROM });
const app = createApp({ store, db, config, payments, mailer });
const port = Number(env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`BettaHub API on http://localhost:${port} (catalog, orders and the rest: mock files in ${mockDir})`);
  console.log(db ? `[data] accounts: ${dbLabel}` : '[data] no database: accounts are in memory and reset on restart.');
  console.log(mailer.mode === 'brevo' ? '[mail] Brevo' : '[mail] DEMO mode: no BREVO_API_KEY, reset codes are shown on the page instead of emailed');
  console.log(paymentConfig.mode === 'xendit'
    ? '[payments] Xendit test mode: Payment Sessions'
    : '[payments] DEMO mode: no XENDIT_SECRET_KEY, payments are simulated on /pay/demo');
});

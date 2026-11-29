import 'dotenv/config';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';
import { openDb } from './db/open.js';
import { createMailer } from './mail/mailer.js';
import { loadUsers } from './db/users.js';
import { loadStore } from './db/mirror.js';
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
const { db, label: dbLabel, local } = await openDb(env);
if (db && !local) {
  // Supabase is migrated on purpose (npm run migrate), never silently at startup.
  const { rows } = await db.query(`SELECT to_regclass('public.users') AS t`);
  if (!rows[0].t) throw new Error('The database has no users table yet. Run: npm run migrate');
}
// Demo accounts are seeded only outside production, and only into an empty users table.
if (db) {
  await loadUsers(db, store, { seedDemo: !isProd });
  await loadStore(db, store, { seedDemo: !isProd });
}
const mailer = createMailer({ brevoApiKey: env.BREVO_API_KEY, mailFrom: env.MAIL_FROM });
const app = createApp({ store, db, config, payments, mailer });
const port = Number(env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`BettaHub API on http://localhost:${port} (shipping, promos, appointments, refunds, reviews and messages: mock files in ${mockDir})`);
  console.log(db ? `[data] accounts, catalog, orders and payments: ${dbLabel}` : '[data] no database: accounts are in memory and reset on restart.');
  console.log(mailer.mode === 'brevo' ? '[mail] Brevo' : '[mail] DEMO mode: no BREVO_API_KEY, reset codes are shown on the page instead of emailed');
  console.log(paymentConfig.mode === 'xendit'
    ? '[payments] Xendit test mode: Payment Sessions'
    : '[payments] DEMO mode: no XENDIT_SECRET_KEY, payments are simulated on /pay/demo');
});

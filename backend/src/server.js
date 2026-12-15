import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';
import { openDb } from './db/open.js';
import { createMailer } from './mail/mailer.js';
import { loadUsers } from './db/users.js';
import { loadStore } from './db/mirror.js';
import { useDataKey } from './crypto/sealed.js';
import { createPaymentProvider, loadPaymentConfig } from './payments/index.js';
import { createCourierTracking } from './tracking/courierTracking.js';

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
useDataKey(otpSecret);

// Render sets RENDER_EXTERNAL_URL to the service's public address.
const appUrl = (env.APP_URL ?? env.RENDER_EXTERNAL_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const paymentConfig = loadPaymentConfig(env);

/** The built frontend (npm run build in frontend/), served by this API in production. */
function frontendDist() {
  // In development Vite serves the site; an old build lying around must not shadow it.
  if (!isProd && !env.FRONTEND_DIST) return undefined;
  const dir = path.resolve(here, env.FRONTEND_DIST ?? '../../frontend/dist');
  if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  if (isProd) console.warn(`[web] no built frontend in ${dir}: only the API is served. Run the build first.`);
  return undefined;
}

const config = {
  jwtSecret,
  otpSecret,
  cookieSecure: isProd,
  appUrl,
  corsOrigins: (env.CORS_ORIGINS ?? appUrl).split(',').map((s) => s.trim()),
  paymentExpiryMinutes: Number(env.PAYMENT_EXPIRY_MINUTES ?? 60),
  // Orders still unpaid this long are cancelled and their fish go back on sale (0 turns it off).
  unpaidOrderHours: Number(env.UNPAID_ORDER_HOURS ?? 24),
  xenditWebhookToken: paymentConfig.webhookToken,
  // Facebook login appears once both are set in Render (from developers.facebook.com) AND FACEBOOK_LOGIN_PUBLIC=true:
  // until Meta verifies the business, only the app's testers could use it, so the button stays hidden.
  facebook: { appId: env.FACEBOOK_APP_ID?.trim(), appSecret: env.FACEBOOK_APP_SECRET?.trim(), public: env.FACEBOOK_LOGIN_PUBLIC === 'true' },
  // Google login appears once both are set in Render (from console.cloud.google.com).
  google: { clientId: env.GOOGLE_CLIENT_ID?.trim(), clientSecret: env.GOOGLE_CLIENT_SECRET?.trim() },
  staticDir: frontendDist(),
};

const mockDir = path.resolve(here, env.MOCK_DIR ?? '../../mock');
const payments = createPaymentProvider(paymentConfig, { appUrl });
const store = createMockStore(mockDir);
const { db, label: dbLabel, local } = await openDb(env);
// Production keeps orders and accounts: throwaway in-memory data would lose them on every restart.
if (!db) throw new Error('DATABASE_URL must be set in production (your Supabase connection string).');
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
const mailer = createMailer({ brevoApiKey: env.BREVO_API_KEY, mailFrom: env.MAIL_FROM, production: isProd });
// J&T and LBC scans on the buyer's map: on once TRACKINGMORE_API_KEY is set (trackingmore.com > Developer > API Key).
const courierTracking = createCourierTracking({ apiKey: env.TRACKINGMORE_API_KEY?.trim() });
if (!courierTracking) console.warn('[config] TRACKINGMORE_API_KEY not set: J&T and LBC locations are not fetched automatically.');
const app = createApp({ store, db, config, payments, mailer, courierTracking });
const port = Number(env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`BettaHub API on port ${port}${config.staticDir ? `, also serving the site from ${config.staticDir}` : ''}`);
  console.log(`[data] ${dbLabel} (testimonials: mock files in ${mockDir})`);
  console.log({
    brevo: '[mail] Brevo',
    demo: '[mail] DEMO mode: no BREVO_API_KEY, reset codes are shown on the page and order emails are only logged',
    off: '[mail] OFF: no BREVO_API_KEY in production, so password reset and order emails cannot be sent. Set BREVO_API_KEY and MAIL_FROM.',
  }[mailer.mode]);
  console.log({
    xendit: '[payments] Xendit test mode: Payment Sessions',
    demo: '[payments] DEMO mode: no XENDIT_SECRET_KEY, payments are simulated on /pay/demo',
    unavailable: `[payments] OFF: ${paymentConfig.reason} Orders are still taken; Pay explains that online payment is not available yet.`,
  }[paymentConfig.mode]);
});

// Render's free plan sleeps after 15 idle minutes. A visit to our own public address every 10 minutes
// keeps the shop fast; the GitHub "Keep the shop awake" task wakes it again after a restart.
if (env.RENDER_EXTERNAL_URL) {
  setInterval(() => {
    fetch(`${env.RENDER_EXTERNAL_URL}/api/health`).catch((err) => console.warn('[keep-awake]', err.message));
  }, 10 * 60 * 1000).unref();
}

// Supabase's free plan pauses a database after a week without use, and browsing is served from memory,
// so a quiet shop would not touch it. A tiny query every 6 hours keeps it counted as in use.
if (!local) {
  setInterval(() => {
    db.query('SELECT 1').catch((err) => console.warn('[db keep-alive]', err.message));
  }, 6 * 60 * 60 * 1000).unref();
}

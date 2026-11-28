import 'dotenv/config';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { createMockStore } from './data/mockStore.js';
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
const app = createApp({ store: createMockStore(mockDir), config, payments });
const port = Number(env.PORT ?? 4000);

app.listen(port, () => {
  console.log(`BettaHub API on http://localhost:${port} (data: mock files in ${mockDir})`);
  console.log(paymentConfig.mode === 'xendit'
    ? '[payments] Xendit test mode: Payment Sessions'
    : '[payments] DEMO mode: no XENDIT_SECRET_KEY, payments are simulated on /pay/demo');
});

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { PGlite } from '@electric-sql/pglite';
import { createPgliteDb } from '../src/db/pg.js';
import { runMigrations } from '../src/db/migrate.js';
import { loadUsers } from '../src/db/users.js';
import { loadStore } from '../src/db/mirror.js';
import { createApp } from '../src/app.js';
import { createMockStore } from '../src/data/mockStore.js';
import { createDemoProvider } from '../src/payments/demoProvider.js';

export const MOCK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mock');
export const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../migrations');

/** In-memory Postgres (PGlite) with migrations applied unless `migrate: false`. */
export async function createTestDb({ migrate = true } = {}) {
  const db = createPgliteDb(new PGlite());
  if (migrate) await runMigrations(db, MIGRATIONS_DIR);
  return db;
}

export const TEST_CONFIG = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters',
  otpSecret: 'test-otp-secret-that-is-at-least-32-chars',
  passwordSignup: true, // many tests make a second customer this way; the live site does not offer it
  corsOrigins: ['http://localhost:5173'],
  appUrl: 'http://localhost:5173',
  paymentExpiryMinutes: 60,
  xenditWebhookToken: 'test-webhook-token',
};

/**
 * The app on mock data, or on a fresh PGlite database when TEST_DB=pglite
 * (`npm run test:pg` runs the whole suite that way).
 */
export async function makeApp(options = {}) {
  if (process.env.TEST_DB === 'pglite') return makePgApp(await createTestDb(), options);
  const store = createMockStore(MOCK_DIR);
  const cfg = { ...TEST_CONFIG, ...options.config };
  const provider = options.payments ?? createDemoProvider({ appUrl: cfg.appUrl });
  return { app: createApp({ store, config: cfg, payments: provider, mailer: options.mailer }), store, payments: provider };
}

/** App whose accounts, catalog, orders and payments live in `db`; the rest still comes from the mock files. */
export async function makePgApp(db, { config, payments, mailer } = {}) {
  const store = createMockStore(MOCK_DIR);
  await loadUsers(db, store, { seedDemo: true });
  await loadStore(db, store, { seedDemo: true });
  const cfg = { ...TEST_CONFIG, ...config };
  const provider = payments ?? createDemoProvider({ appUrl: cfg.appUrl });
  return { app: createApp({ store, db, config: cfg, payments: provider, mailer }), store, payments: provider, db };
}

export async function login(app, identifier, password) {
  const res = await request(app).post('/api/auth/login').send({ identifier, password });
  return res.body.token;
}
export const asCustomer = (app) => login(app, 'demo_customer', 'Customer123!');
export const asAdmin = (app) => login(app, 'demo_admin', 'Admin123!');

export const ADDRESS = { fullName: 'Demo Customer', phone: '0917 123 4567', line1: '12 Sampaguita St, Brgy. Uno', city: 'Quezon City', province: 'Metro Manila', postalCode: '1100' };

export function placeOrder(app, token, body) {
  return request(app).post('/api/orders').set('Authorization', `Bearer ${token}`).send({
    items: [{ productId: 'prd-001', quantity: 2 }],
    shippingMethodId: 'ship-jnt',
    shippingAddress: ADDRESS,
    clientRequestId: crypto.randomUUID(),
    ...body,
  });
}

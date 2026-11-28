import path from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockStore } from '../src/data/mockStore.js';
import { createDemoProvider } from '../src/payments/demoProvider.js';

export const MOCK_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../mock');

export const TEST_CONFIG = {
  jwtSecret: 'test-secret-that-is-at-least-32-characters',
  corsOrigins: ['http://localhost:5173'],
  appUrl: 'http://localhost:5173',
  paymentExpiryMinutes: 60,
  xenditWebhookToken: 'test-webhook-token',
};

export function makeApp({ payments, config } = {}) {
  const store = createMockStore(MOCK_DIR);
  const cfg = { ...TEST_CONFIG, ...config };
  const provider = payments ?? createDemoProvider({ appUrl: cfg.appUrl });
  return { app: createApp({ store, config: cfg, payments: provider }), store, payments: provider };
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

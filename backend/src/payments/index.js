import { AppError } from '../errors.js';
import { createDemoProvider } from './demoProvider.js';
import { createXenditProvider } from './xendit.js';

const NOT_A_KEY = 'XENDIT_SECRET_KEY is not a Xendit secret key. It should start with xnd_development_ (test mode) or xnd_production_ (live).';

/** Decide the payment mode from environment variables, refusing unsafe combinations. */
export function loadPaymentConfig(env) {
  const key = env.XENDIT_SECRET_KEY?.trim();
  const isProd = env.NODE_ENV === 'production';
  if (!key) {
    // Production never uses demo payments (anyone could mark an order paid): online payment is simply off,
    // and buyers pay by GCash, bank, QR or cash on delivery.
    if (isProd) return { mode: 'unavailable', reason: 'XENDIT_SECRET_KEY is not set.' };
    return { mode: 'demo' };
  }
  // Something else was pasted here (a password, the public key). The shop still starts, so it can keep
  // selling and taking orders, but online payment is off until the key is fixed. The value is never echoed.
  if (!/^xnd_(development|production)_\S+$/.test(key)) return { mode: 'unavailable', reason: NOT_A_KEY };
  if (key.startsWith('xnd_production_') && !isProd) {
    throw new Error('Refusing a live Xendit key outside production. Use a test-mode key for development.');
  }
  if (!env.XENDIT_WEBHOOK_TOKEN?.trim()) {
    throw new Error('XENDIT_WEBHOOK_TOKEN must be set when XENDIT_SECRET_KEY is used (from Xendit Dashboard > Webhooks).');
  }
  return { mode: 'xendit', secretKey: key, webhookToken: env.XENDIT_WEBHOOK_TOKEN.trim() };
}

/** Online payment switched off: Pay explains that instead of failing as if the provider were down. */
export function createUnavailableProvider() {
  const off = () => { throw new AppError(503, 'PAYMENTS_UNAVAILABLE', "Online payment isn't available yet. Your order is safe; please contact the shop to arrange payment."); };
  return { mode: 'unavailable', createSession: async () => off(), getSession: async () => off() };
}

export function createPaymentProvider(paymentConfig, { appUrl }) {
  if (paymentConfig.mode === 'unavailable') return createUnavailableProvider();
  return paymentConfig.mode === 'xendit'
    ? createXenditProvider({ secretKey: paymentConfig.secretKey })
    : createDemoProvider({ appUrl });
}

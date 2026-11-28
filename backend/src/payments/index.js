import { createDemoProvider } from './demoProvider.js';
import { createXenditProvider } from './xendit.js';

/** Decide the payment mode from environment variables, refusing unsafe combinations. */
export function loadPaymentConfig(env) {
  const key = env.XENDIT_SECRET_KEY?.trim();
  const isProd = env.NODE_ENV === 'production';
  if (!key) {
    if (isProd) throw new Error('XENDIT_SECRET_KEY must be set in production; demo payments are for development only.');
    return { mode: 'demo' };
  }
  if (key.startsWith('xnd_production_') && !isProd) {
    throw new Error('Refusing a live Xendit key outside production. Use a test-mode key for development.');
  }
  if (!env.XENDIT_WEBHOOK_TOKEN?.trim()) {
    throw new Error('XENDIT_WEBHOOK_TOKEN must be set when XENDIT_SECRET_KEY is used (from Xendit Dashboard > Webhooks).');
  }
  return { mode: 'xendit', secretKey: key, webhookToken: env.XENDIT_WEBHOOK_TOKEN.trim() };
}

export function createPaymentProvider(paymentConfig, { appUrl }) {
  return paymentConfig.mode === 'xendit'
    ? createXenditProvider({ secretKey: paymentConfig.secretKey })
    : createDemoProvider({ appUrl });
}

import { Router } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { realEmail, requireAuth } from './auth.js';
import { settleSession } from '../payments/settle.js';
import { publicOrder } from './orders.js';

export function publicPayment(store, p) {
  const order = store.orders.find((o) => o.id === p.orderId);
  return {
    id: p.id,
    orderNumber: order?.number ?? null,
    provider: p.provider,
    providerSessionId: p.providerSessionId,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    checkoutUrl: p.status === 'pending' ? p.checkoutUrl : null,
    expiresAt: p.expiresAt,
    paidAt: p.paidAt ?? null,
    createdAt: p.createdAt,
  };
}

const sameSecret = (a = '', b = '') => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

const providerDown = () => new AppError(502, 'PAYMENT_PROVIDER', "We couldn't reach the payment provider. Your order is safe; please try again in a moment.");

export function paymentsRouter(store, config, provider, writes, notifyOrder = () => {}) {
  const router = Router();
  const auth = requireAuth(config);

  const ownOrder = (req) => {
    const order = store.orders.find((o) => o.number === req.params.number && o.userId === req.user.id);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'We could not find that order in your account.');
    return order;
  };
  const isLive = (p) => p.status === 'pending' && (!p.expiresAt || new Date(p.expiresAt) > new Date());

  router.post('/account/orders/:number/pay', auth, async (req, res) => {
    const order = ownOrder(req);
    if (order.status !== 'pending' || order.paymentStatus !== 'unpaid') {
      throw new AppError(409, 'NOT_PAYABLE', order.paymentStatus === 'paid' ? 'This order is already paid.' : 'This order can no longer be paid.');
    }
    const existing = store.payments.find((p) => p.orderId === order.id && isLive(p));
    if (existing) return res.json({ payment: publicPayment(store, existing) });

    const user = store.users.find((u) => u.id === req.user.id);
    const attempt = store.payments.filter((p) => p.orderId === order.id).length + 1;
    const expiresAt = new Date(Date.now() + config.paymentExpiryMinutes * 60_000).toISOString();
    const back = `${config.appUrl}/account/orders/${order.number}?payment=return`;

    let session;
    try {
      session = await provider.createSession({
        referenceId: `${order.number}-${attempt}`,
        amount: order.total,
        currency: 'PHP',
        description: `BettaHub order ${order.number}`,
        customer: { id: user.id, email: realEmail(user.email), name: user.fullName },
        expiresAt,
        successUrl: back,
        cancelUrl: back,
      });
    } catch (err) {
      if (err.code === 'PAYMENTS_UNAVAILABLE') throw err; // switched off on purpose: say so, don't blame the provider
      console.error(`[payments] createSession failed for ${order.number}: ${err.message}`);
      throw providerDown();
    }

    // The order may have changed while we waited on the provider.
    if (order.status !== 'pending' || order.paymentStatus !== 'unpaid') throw new AppError(409, 'NOT_PAYABLE', 'This order can no longer be paid.');

    const now = new Date().toISOString();
    const payment = {
      id: `pay-${randomUUID()}`,
      orderId: order.id,
      userId: order.userId,
      provider: provider.mode,
      providerSessionId: session.id,
      amount: order.total,
      currency: 'PHP',
      status: 'pending',
      checkoutUrl: session.checkoutUrl,
      expiresAt: session.expiresAt ?? expiresAt,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };
    await writes.insertPayment(payment);
    store.payments.push(payment);
    res.status(201).json({ payment: publicPayment(store, payment) });
  });

  router.post('/account/orders/:number/payment/check', auth, async (req, res) => {
    const order = ownOrder(req);
    const pending = store.payments.filter((p) => p.orderId === order.id && p.status === 'pending');
    try {
      for (const p of pending) await settleSession(store, provider, p.providerSessionId, writes, notifyOrder);
    } catch (err) {
      console.error(`[payments] status check failed for ${order.number}: ${err.message}`);
      throw providerDown();
    }
    res.json({ order: publicOrder(store, order) });
  });

  router.get('/account/payments', auth, (req, res) => {
    const items = store.payments
      .filter((p) => p.userId === req.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => publicPayment(store, p));
    res.json({ items });
  });

  // Xendit calls this when a session completes or expires. It is only a nudge:
  // settleSession asks Xendit's API for the real status before changing anything.
  router.post('/payments/xendit/webhook', async (req, res) => {
    if (config.xenditWebhookToken && !sameSecret(req.get('x-callback-token'), config.xenditWebhookToken)) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid webhook token.');
    }
    const sessionId = req.body?.data?.payment_session_id;
    if (typeof sessionId === 'string' && sessionId.length <= 64) {
      try {
        await settleSession(store, provider, sessionId, writes, notifyOrder);
      } catch (err) {
        // A non-2xx makes Xendit retry later, which is what we want.
        console.error(`[payments] webhook settle failed for ${sessionId}: ${err.message}`);
        throw providerDown();
      }
    }
    res.json({ received: true });
  });

  const simulateBody = z.object({ outcome: z.enum(['paid', 'expired']) });
  router.post('/payments/demo/:sessionId/simulate', auth, async (req, res) => {
    const payment = store.payments.find((p) => p.providerSessionId === req.params.sessionId && p.userId === req.user.id);
    if (provider.mode !== 'demo' || !payment) throw new AppError(404, 'NOT_FOUND', 'That demo payment does not exist.');
    const { outcome } = parse(simulateBody, req.body);
    provider.simulate(payment.providerSessionId, outcome);
    await settleSession(store, provider, payment.providerSessionId, writes, notifyOrder);
    const order = store.orders.find((o) => o.id === payment.orderId);
    res.json({ payment: publicPayment(store, payment), orderNumber: order.number });
  });

  router.get('/payments/demo/:sessionId', auth, (req, res) => {
    const payment = store.payments.find((p) => p.providerSessionId === req.params.sessionId && p.userId === req.user.id);
    if (provider.mode !== 'demo' || !payment) throw new AppError(404, 'NOT_FOUND', 'That demo payment does not exist.');
    res.json({ payment: publicPayment(store, payment) });
  });

  return router;
}

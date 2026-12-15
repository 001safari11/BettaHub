import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { orderChanged, refundChanged } from '../db/writes.js';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';

export const REFUND_REASONS = ['dead_on_arrival', 'damaged', 'wrong_item', 'not_as_described', 'order_cancelled', 'other'];
const OPEN = new Set(['pending', 'approved']);
const NEXT = { pending: ['approved', 'rejected'], approved: ['refunded', 'rejected'], rejected: [], refunded: [] };

const requestBody = z.object({
  reason: z.enum(REFUND_REASONS, { error: 'Choose a reason.' }),
  details: z.string().trim().min(10, 'Tell us what happened in at least a few words.').max(1000),
  items: z.array(z.object({ productId: z.string().max(60), quantity: z.number().int().min(1) })).max(50).optional(),
});

const decideBody = z.object({
  status: z.enum(['approved', 'rejected', 'refunded']),
  amount: z.number().int().min(1, 'Enter at least ₱1.').optional(),
  note: z.string().trim().max(500).optional(),
  reference: z.string().trim().max(80).optional(),
});

const refundedSoFar = (store, orderId) => store.refundRequests
  .filter((r) => r.orderId === orderId && r.status === 'refunded')
  .reduce((s, r) => s + r.approvedAmount, 0);

export function latestRefund(store, orderId) {
  const r = store.refundRequests.filter((x) => x.orderId === orderId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return r ? { number: r.number, status: r.status, approvedAmount: r.approvedAmount, adminNote: r.adminNote } : null;
}

function publicRefund(store, r, withCustomer = false) {
  const order = store.orders.find((o) => o.id === r.orderId);
  const { userId: _u, ...rest } = r;
  const out = { ...rest, orderNumber: order?.number ?? null, orderTotal: order?.total ?? null };
  if (withCustomer) {
    const u = store.users.find((x) => x.id === r.userId);
    out.customer = u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
  }
  return out;
}

export function refundsRouter(store, config, writes, alertShop = () => {}) {
  const router = Router();

  router.post('/account/orders/:number/refund-request', requireAuth(config), requireRole('customer'), async (req, res) => {
    const order = store.orders.find((o) => o.number === req.params.number && o.userId === req.user.id);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'We could not find that order in your account.');
    const body = parse(requestBody, req.body);

    const refundDue = order.status === 'cancelled' && order.paymentStatus === 'refund_due';
    if (order.status !== 'delivered' && !refundDue) {
      throw new AppError(409, 'NOT_REFUNDABLE', 'Refunds can be requested once an order is delivered, or when the shop cancels a paid order.');
    }
    if (store.refundRequests.some((r) => r.orderId === order.id && OPEN.has(r.status))) {
      throw new AppError(409, 'REFUND_OPEN', 'This order already has a refund request in progress.');
    }

    let items;
    let requestedAmount;
    if (refundDue || !body.items?.length) {
      items = order.items.map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice }));
      requestedAmount = order.total - refundedSoFar(store, order.id);
    } else {
      items = [];
      for (const want of body.items) {
        const line = order.items.find((i) => i.productId === want.productId);
        if (!line) throw new AppError(400, 'VALIDATION', 'Choose items from this order.', { items: 'That item is not in this order.' });
        if (want.quantity > line.quantity) throw new AppError(400, 'VALIDATION', 'Check the quantities.', { items: `You ordered ${line.quantity} of ${line.name}.` });
        items.push({ productId: line.productId, name: line.name, quantity: want.quantity, unitPrice: line.unitPrice });
      }
      requestedAmount = items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    }

    const max = store.refundRequests.reduce((m, r) => Math.max(m, Number(r.number.replace(/\D/g, '')) || 0), 1000);
    const at = new Date().toISOString();
    const refund = {
      id: `rf-${randomUUID()}`,
      number: `RF-${max + 1}`,
      orderId: order.id,
      userId: req.user.id,
      reason: body.reason,
      details: body.details,
      items,
      requestedAmount,
      approvedAmount: null,
      status: 'pending',
      adminNote: null,
      reference: null,
      history: [{ status: 'pending', at }],
      createdAt: at,
    };
    // The database re-checks "one open request per order" and assigns the number.
    refund.number = (await writes.placeRefund(refund)).number ?? refund.number;
    store.refundRequests.push(refund);
    alertShop('refund', refund);
    res.status(201).json({ refund: publicRefund(store, refund) });
  });

  router.get('/account/refunds', requireAuth(config), (req, res) => {
    const items = store.refundRequests
      .filter((r) => r.userId === req.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => publicRefund(store, r));
    res.json({ items });
  });

  const admin = [requireAuth(config), requireRole('admin')];

  router.get('/admin/refunds', ...admin, (req, res) => {
    const q = parse(z.object({ status: z.string().max(20).optional() }), req.query);
    const items = store.refundRequests
      .filter((r) => !q.status || r.status === q.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => publicRefund(store, r, true));
    res.json({ items, total: items.length });
  });

  router.patch('/admin/refunds/:number', ...admin, async (req, res) => {
    const refund = store.refundRequests.find((r) => r.number === req.params.number);
    if (!refund) throw new AppError(404, 'NOT_FOUND', 'No refund request with that number.');
    const body = parse(decideBody, req.body);
    if (!NEXT[refund.status].includes(body.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `A ${refund.status} request can't become ${body.status}.`, undefined, { allowed: NEXT[refund.status] });
    }
    const order = store.orders.find((o) => o.id === refund.orderId);
    const maxAmount = order.total - refundedSoFar(store, order.id);

    const changes = { status: body.status, ...(body.note && { adminNote: body.note }) };
    let paymentStatus = null;
    if (body.status === 'approved') {
      if (!body.amount || body.amount > maxAmount) {
        throw new AppError(400, 'VALIDATION', `Approve an amount between ₱1 and ₱${maxAmount}.`, { amount: `Up to ₱${maxAmount}.` });
      }
      changes.approvedAmount = body.amount;
    }
    if (body.status === 'rejected' && !body.note) {
      throw new AppError(400, 'VALIDATION', 'Tell the customer why the request is rejected.', { note: 'Enter a reason.' });
    }
    if (body.status === 'refunded') {
      if (!body.reference) {
        throw new AppError(400, 'VALIDATION', 'Add the refund reference from Xendit so it can be traced.', { reference: 'Enter the refund reference.' });
      }
      changes.reference = body.reference;
      const total = refundedSoFar(store, order.id) + refund.approvedAmount;
      paymentStatus = total >= order.total ? 'refunded' : 'partially_refunded';
    }
    const entry = { status: body.status, at: new Date().toISOString(), by: req.user.id, ...(body.note && { note: body.note }) };

    // The decision and the order's payment status are saved together, or not at all.
    await writes.transaction(async (w) => {
      if (!(await w.updateRefund({ ...refund, ...changes }, entry, refund))) throw refundChanged();
      if (paymentStatus && !(await w.updateOrder({ ...order, paymentStatus }, undefined, order))) throw orderChanged();
    });
    Object.assign(refund, changes);
    refund.history.push(entry);
    if (paymentStatus) order.paymentStatus = paymentStatus;
    res.json({ refund: publicRefund(store, refund, true) });
  });

  return router;
}

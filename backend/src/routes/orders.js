import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';
import { quoteCart } from './cart.js';
import { cancelOrder } from '../payments/settle.js';
import { latestRefund } from './refunds.js';
import { orderChanged } from '../db/writes.js';
import { livePosition } from './ride.js';

const required = (msg) => z.string({ error: msg }).trim().min(1, msg);

export const phPhone = z.string().trim().transform((s) => s.replace(/[\s-]/g, '')).pipe(z.string().regex(/^(\+63|0)9\d{9}$/, 'Use a PH mobile number like 0917 123 4567.'));

/** A delivery address: used at checkout and for saved addresses. */
export const addressSchema = z.object({
  fullName: required('Enter the recipient name.').max(100),
  phone: phPhone,
  line1: required('Enter the house no., street and barangay.').max(200),
  city: required('Enter the city or municipality.').max(100),
  province: required('Enter the province.').max(100),
  postalCode: z.string().trim().regex(/^\d{4}$/, 'Postal codes have 4 digits.'),
});

const placeBody = z.object({
  items: z.array(z.object({
    productId: z.string().max(40),
    quantity: z.number().int().min(1).max(99),
  })).min(1, 'Your cart is empty.').max(50),
  shippingMethodId: required('Choose a delivery option.').max(40),
  promoCode: z.string().trim().max(30).optional(),
  clientRequestId: z.uuid(),
  shippingAddress: addressSchema,
});

const CANCELLABLE = new Set(['pending', 'processing']);

export const isLink = (s) => /^https:\/\//i.test(s ?? '');

/** Delivery days from the courier's own words: "2–4 days" → [2, 4], "Same day…" → [0, 0], anything else → null. */
export function etaDays(text = '') {
  if (/same.?day/i.test(text)) return [0, 0];
  const n = text.match(/\d+/g)?.map(Number);
  return n ? [n[0], n[1] ?? n[0]] : null;
}

/** While the parcel is on its way: the ship date plus the courier's delivery days. */
function estimatedArrival(o, method) {
  const shipped = o.statusHistory?.find((h) => h.status === 'shipped')?.at;
  const days = etaDays(method?.etaText);
  if (!shipped || !days || !['shipped', 'out_for_delivery'].includes(o.status)) return null;
  const add = (d) => new Date(Date.parse(shipped) + d * 864e5).toISOString();
  return { from: add(days[0]), to: add(days[1]) };
}

export function publicOrder(store, o) {
  const method = store.shippingMethods.find((m) => m.id === o.shippingMethodId);
  const { clientRequestId: _c, userId: _u, livePosition: _l, ...rest } = o;
  const latest = store.payments
    .filter((p) => p.orderId === o.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return {
    ...rest,
    items: o.items.map((i) => ({ ...i, lineTotal: i.lineTotal ?? i.unitPrice * i.quantity })),
    shippingMethod: method ? {
      id: method.id, provider: method.provider, name: method.name, etaText: method.etaText,
      // The courier's tracking page, once the shop has set one and the order has a tracking number.
      // A link (Lalamove's live map) is the tracking page itself.
      trackingUrl: isLink(o.trackingNumber) ? o.trackingNumber
        : method.trackingUrlTemplate && o.trackingNumber
          ? method.trackingUrlTemplate.replace('{tracking}', encodeURIComponent(o.trackingNumber)) : null,
    } : null,
    estimatedArrival: estimatedArrival(o, method),
    live: livePosition(o),
    payment: latest
      ? { status: latest.status, provider: latest.provider, providerSessionId: latest.providerSessionId, checkoutUrl: latest.status === 'pending' ? latest.checkoutUrl : null, expiresAt: latest.expiresAt, paidAt: latest.paidAt ?? null }
      : null,
    refund: latestRefund(store, o.id),
    shopRating: (({ rating, body, createdAt } = {}) => (rating ? { rating, body, createdAt } : null))(
      store.ratings?.find((r) => r.kind === 'shop' && r.orderId === o.id)),
  };
}

function nextNumber(store) {
  const max = store.orders.reduce((m, o) => Math.max(m, Number(o.number.replace(/\D/g, '')) || 0), 1000);
  return `BH-${max + 1}`;
}

export function ordersRouter(store, config, writes, { notifyOrder = () => {}, alertShop = () => {} } = {}) {
  const router = Router();
  const auth = requireAuth(config);

  const findOwn = (req) => {
    const order = store.orders.find((o) => o.number === req.params.number && o.userId === req.user.id);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'We could not find that order in your account.');
    return order;
  };

  router.post('/orders', auth, requireRole('customer'), async (req, res) => {
    const body = parse(placeBody, req.body);

    const existing = store.orders.find((o) => o.userId === req.user.id && o.clientRequestId === body.clientRequestId);
    if (existing) return res.status(200).json({ order: publicOrder(store, existing) });

    // The in-memory quote gives the friendly per-item messages. The database then takes
    // the stock in one transaction (writes.placeOrder), which is what prevents overselling.
    const quote = quoteCart(store, body);
    if (quote.issues.length) {
      throw new AppError(409, 'STOCK_CHANGED', 'Some items in your cart changed. Please review your cart.', undefined, { issues: quote.issues });
    }
    if (body.promoCode && !quote.promo) {
      throw new AppError(409, 'PROMO_INVALID', quote.promoError ?? 'That promo code is not valid.');
    }
    if (!quote.shippingMethod) throw new AppError(400, 'VALIDATION', 'Choose a delivery option.', { shippingMethodId: 'Choose a delivery option.' });

    const now = new Date().toISOString();
    const order = {
      id: `ord-${randomUUID()}`,
      number: null, // assigned below: by the database, or from memory without one
      userId: req.user.id,
      clientRequestId: body.clientRequestId,
      status: 'pending',
      paymentStatus: 'unpaid',
      paymentReference: null,
      shippingMethodId: quote.shippingMethod.id,
      trackingNumber: null,
      shippingAddress: body.shippingAddress,
      // Snapshot of what was bought, at the price paid (skills.md §7).
      items: quote.lines.map(({ productId, name, sku, unitPrice, quantity, lineTotal }) => ({ productId, name, sku, unitPrice, quantity, lineTotal })),
      subtotal: quote.subtotal,
      discount: quote.discount,
      promoCode: quote.promo?.code ?? null,
      shippingFee: quote.shippingFee,
      total: quote.total,
      statusHistory: [{ status: 'pending', at: now }],
      createdAt: now,
    };
    const saved = await writes.placeOrder(order);
    if (saved.existing) {
      // The same checkout already reached another server: answer with that order.
      if (!store.orders.some((o) => o.id === saved.existing.id)) store.orders.push(saved.existing);
      for (const [id, stock] of Object.entries(saved.stock ?? {})) {
        const product = store.products.find((p) => p.id === id);
        if (product) product.stock = stock;
      }
      return res.status(200).json({ order: publicOrder(store, saved.existing) });
    }
    order.number = saved.number ?? nextNumber(store);
    for (const line of quote.lines) {
      const product = store.products.find((p) => p.id === line.productId);
      // The database's count wins: another server may have sold some since this one loaded.
      product.stock = saved.stock?.[line.productId] ?? product.stock - line.quantity;
    }
    store.orders.push(order);
    notifyOrder(order, 'placed');
    alertShop('order', order);
    res.status(201).json({ order: publicOrder(store, order) });
  });

  router.get('/account/orders', auth, (req, res) => {
    const items = store.orders
      .filter((o) => o.userId === req.user.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => publicOrder(store, o));
    res.json({ items });
  });

  router.get('/account/orders/:number', auth, (req, res) => {
    res.json({ order: publicOrder(store, findOwn(req)) });
  });

  router.post('/account/orders/:number/cancel', auth, async (req, res) => {
    const order = findOwn(req);
    if (!CANCELLABLE.has(order.status) || order.paymentStatus === 'paid') {
      throw new AppError(409, 'NOT_CANCELLABLE', order.status === 'cancelled'
        ? 'This order is already cancelled.'
        : 'This order can no longer be cancelled here. Request a refund instead.');
    }
    // Stock goes back on sale and any open checkout for this order is abandoned with it.
    await cancelOrder(store, writes, order, { status: 'cancelled', at: new Date().toISOString() });
    res.json({ order: publicOrder(store, order) });
  });

  // Cash on delivery: the order moves on unpaid (so it is not auto-cancelled) and the courier collects.
  router.post('/account/orders/:number/cod', auth, async (req, res) => {
    const order = findOwn(req);
    if (!store.storeInfo?.payment?.cod) throw new AppError(409, 'COD_OFF', "This shop doesn't offer cash on delivery right now.");
    if (order.status !== 'pending' || order.paymentStatus !== 'unpaid') throw new AppError(409, 'NOT_PAYABLE', 'This order can no longer change how it is paid.');
    const entry = { status: 'processing', at: new Date().toISOString(), note: 'Cash on delivery' };
    if (!(await writes.updateOrder({ ...order, status: 'processing' }, entry, order))) throw orderChanged();
    order.status = 'processing';
    order.statusHistory = [...(order.statusHistory ?? []), entry];
    alertShop('cod', order);
    res.json({ order: publicOrder(store, order) });
  });

  // "I've paid": the buyer sends the reference from their GCash or bank receipt. The order stays
  // pending and unpaid until the shop checks the money arrived and marks it paid; it is no longer
  // auto-cancelled meanwhile. Sending again replaces the reference (to fix a typo).
  router.post('/account/orders/:number/payment-sent', auth, async (req, res) => {
    const order = findOwn(req);
    const body = parse(paymentSentBody, req.body);
    if (order.status !== 'pending' || order.paymentStatus !== 'unpaid') throw new AppError(409, 'NOT_PAYABLE', 'This order is already paid or closed.');
    const entry = { status: 'pending', at: new Date().toISOString(), note: `Buyer says paid by ${SENT_BY[body.method]}, reference ${body.reference}` };
    if (!(await writes.updateOrder({ ...order, paymentReference: body.reference }, entry, order))) throw orderChanged();
    order.paymentReference = body.reference;
    order.statusHistory = [...(order.statusHistory ?? []), entry];
    alertShop('payment_sent', order);
    res.json({ order: publicOrder(store, order) });
  });

  return router;
}

const SENT_BY = { qrph: 'QR', gcash: 'GCash', bank: 'bank transfer' };
const paymentSentBody = z.object({
  method: z.enum(Object.keys(SENT_BY), { error: 'Choose how you paid.' }),
  reference: z.string({ error: 'Enter the reference number from your receipt.' }).trim()
    .min(4, 'Enter the reference number from your receipt.').max(60, 'That reference is too long.'),
});

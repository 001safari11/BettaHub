/**
 * Cancels an order everywhere: saved first (items back on sale, open checkouts expired,
 * history entry), then the in-memory copy. Used by customer, admin and expiry cancels.
 */
export async function cancelOrder(store, writes, order, entry, paymentStatus = order.paymentStatus, trackingNumber = order.trackingNumber) {
  const { stock } = await writes.cancelOrder(order, entry, { paymentStatus, trackingNumber });
  for (const item of order.items) {
    const product = store.products.find((p) => p.id === item.productId);
    // The database's count wins when there is one: another server may have changed it.
    if (product) product.stock = stock?.[item.productId] ?? product.stock + item.quantity;
  }
  for (const p of store.payments) {
    if (p.orderId === order.id && p.status === 'pending') Object.assign(p, { status: 'expired', updatedAt: entry.at });
  }
  order.status = 'cancelled';
  order.paymentStatus = paymentStatus;
  order.trackingNumber = trackingNumber;
  order.statusHistory = [...(order.statusHistory ?? []), entry];
}

/**
 * Cancels orders still unpaid `maxAgeMs` after they were placed, so a buyer who never pays
 * (or cannot, while payments are down) does not keep a one-of-a-kind fish off the shelf.
 * The buyer gets the "payment not completed in time" email. Returns how many were cancelled.
 */
export async function expireUnpaidOrders(store, writes, notifyOrder, { maxAgeMs, now = new Date() }) {
  const cutoff = now.getTime() - maxAgeMs;
  // An unpaid order with a reference is one the buyer says they paid: the shop checks it, not the clock.
  const stale = store.orders.filter((o) => o.status === 'pending' && o.paymentStatus === 'unpaid' && !o.paymentReference && Date.parse(o.createdAt) <= cutoff);
  let cancelled = 0;
  for (const order of stale) {
    try {
      await cancelOrder(store, writes, order, { status: 'cancelled', at: now.toISOString(), reason: 'payment_expired' });
      notifyOrder(order, 'cancelled');
      cancelled++;
    } catch (err) {
      // Another server (or the buyer, or a payment) changed it first: nothing to undo.
      if (err.code !== 'ORDER_CHANGED') console.error(`[orders] could not expire ${order.number}: ${err.message}`);
    }
  }
  return cancelled;
}

/**
 * Apply the provider's view of a payment session to our records.
 * The webhook body is never trusted: the status and amount always come from
 * the provider's API. Safe to call any number of times for the same session.
 */
export async function settleSession(store, provider, sessionId, writes, notifyOrder = () => {}) {
  const payment = store.payments.find((p) => p.providerSessionId === sessionId);
  if (!payment || payment.status !== 'pending') return payment ?? null;

  const session = await provider.getSession(sessionId);

  // Re-check after the await: a concurrent call may have settled it already.
  if (payment.status !== 'pending') return payment;
  const order = store.orders.find((o) => o.id === payment.orderId);
  const now = new Date().toISOString();

  if (session.status === 'COMPLETED') {
    if (session.amount !== payment.amount) {
      await writes.updatePayment({ ...payment, status: 'needs_review', updatedAt: now });
      Object.assign(payment, { status: 'needs_review', updatedAt: now });
      console.warn(`[payments] amount mismatch on ${payment.id}: expected ${payment.amount}, provider reported ${session.amount}`);
      return payment;
    }
    const paid = { ...payment, status: 'paid', paidAt: now, updatedAt: now };
    const orderChanges = order && order.paymentStatus !== 'paid'
      ? { paymentStatus: 'paid', paymentReference: payment.providerSessionId, ...(order.status === 'pending' && { status: 'processing' }) }
      : null;
    const entry = orderChanges?.status ? { status: 'processing', at: now } : undefined;
    // The payment is saved either way; the order only if no other server has moved it on.
    const orderSaved = await writes.transaction(async (w) => {
      await w.updatePayment(paid);
      return orderChanges ? w.updateOrder({ ...order, ...orderChanges }, entry, order) : false;
    });
    Object.assign(payment, paid);
    if (orderSaved) {
      Object.assign(order, orderChanges);
      if (entry) order.statusHistory = [...(order.statusHistory ?? []), entry];
      notifyOrder(order, 'paid'); // once: a second settle of this payment returns early above
    }
    return payment;
  }

  if (session.status === 'EXPIRED' || session.status === 'CANCELED') {
    const otherOpen = store.payments.some((p) => p.orderId === payment.orderId && p.id !== payment.id && ['pending', 'paid'].includes(p.status));
    // An unpaid order whose checkout lapsed gives its fish back to the shelf.
    if (order && order.paymentStatus === 'unpaid' && order.status === 'pending' && !otherOpen) {
      // cancelOrder also expires this payment, in the same transaction.
      await cancelOrder(store, writes, order, { status: 'cancelled', at: now, reason: 'payment_expired' });
      notifyOrder(order, 'cancelled');
    } else {
      await writes.updatePayment({ ...payment, status: 'expired', updatedAt: now });
      Object.assign(payment, { status: 'expired', updatedAt: now });
    }
  }
  return payment;
}

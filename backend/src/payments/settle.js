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

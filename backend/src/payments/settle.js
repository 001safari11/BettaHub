/** Put an order's items back on sale. */
export function releaseStock(store, order) {
  for (const item of order.items) {
    const product = store.products.find((p) => p.id === item.productId);
    if (product) product.stock += item.quantity;
  }
}

function addHistory(order, status, at, reason) {
  order.statusHistory = [...(order.statusHistory ?? []), { status, at, ...(reason && { reason }) }];
}

/**
 * Apply the provider's view of a payment session to our records.
 * The webhook body is never trusted: the status and amount always come from
 * the provider's API. Safe to call any number of times for the same session.
 */
export async function settleSession(store, provider, sessionId) {
  const payment = store.payments.find((p) => p.providerSessionId === sessionId);
  if (!payment || payment.status !== 'pending') return payment ?? null;

  const session = await provider.getSession(sessionId);

  // Re-check after the await: a concurrent call may have settled it already.
  if (payment.status !== 'pending') return payment;
  const order = store.orders.find((o) => o.id === payment.orderId);
  const now = new Date().toISOString();

  if (session.status === 'COMPLETED') {
    if (session.amount !== payment.amount) {
      payment.status = 'needs_review';
      payment.updatedAt = now;
      console.warn(`[payments] amount mismatch on ${payment.id}: expected ${payment.amount}, provider reported ${session.amount}`);
      return payment;
    }
    payment.status = 'paid';
    payment.paidAt = now;
    payment.updatedAt = now;
    if (order && order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid';
      order.paymentReference = payment.providerSessionId;
      if (order.status === 'pending') {
        order.status = 'processing';
        addHistory(order, 'processing', now);
      }
    }
    return payment;
  }

  if (session.status === 'EXPIRED' || session.status === 'CANCELED') {
    payment.status = 'expired';
    payment.updatedAt = now;
    const otherOpen = store.payments.some((p) => p.orderId === payment.orderId && p.id !== payment.id && ['pending', 'paid'].includes(p.status));
    // An unpaid order whose checkout lapsed gives its fish back to the shelf.
    if (order && order.paymentStatus === 'unpaid' && order.status === 'pending' && !otherOpen) {
      order.status = 'cancelled';
      addHistory(order, 'cancelled', now, 'payment_expired');
      releaseStock(store, order);
    }
  }
  return payment;
}

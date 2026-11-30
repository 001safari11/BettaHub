import { publicOrder } from '../routes/orders.js';

const peso = (n) => `₱${n.toLocaleString('en-PH')}`;

/** Subject and body for one order update, or null if this kind is not emailed. */
export function orderEmail(store, order, kind, appUrl) {
  const o = publicOrder(store, order);
  const link = `${appUrl}/account/orders/${o.number}`;
  const items = o.items.map((i) => `  ${i.quantity} × ${i.name}  ${peso(i.lineTotal)}`).join('\n');
  if (kind === 'paid') {
    return {
      subject: `BettaHub order ${o.number} is confirmed`,
      body: `We've received your payment of ${peso(o.total)}. We're getting your order ready and will email you when it ships.\n\n${items}\n\nDelivery: ${o.shippingMethod?.provider ?? 'courier'}, ${o.shippingMethod?.etaText ?? ''}`.trimEnd(),
      link,
    };
  }
  if (kind === 'shipped') {
    const courier = o.shippingMethod?.provider ?? 'the courier';
    return {
      subject: `Your BettaHub order ${o.number} has shipped`,
      body: `Your order is on its way with ${courier}. Tracking number: ${o.trackingNumber}.${o.shippingMethod?.trackingUrl ? `\nTrack it: ${o.shippingMethod.trackingUrl}` : ''}\n\nPlease have someone ready to receive it: live fish should go into their tank soon after they arrive.`,
      link,
    };
  }
  if (kind === 'cancelled') {
    const last = o.statusHistory?.at(-1) ?? {};
    const why = last.reason === 'payment_expired' ? 'The payment was not completed in time, so the items went back on sale.' : last.note ? `Reason: ${last.note}` : '';
    const refund = o.paymentStatus === 'refund_due' ? `\n\nYou paid ${peso(o.total)}. We owe you a refund and will email you once it's sent.` : '';
    return { subject: `Your BettaHub order ${o.number} was cancelled`, body: `${why}${refund}`.trim(), link };
  }
  return null;
}

/**
 * Returns notify(order, kind): emails the order's customer about it. Best effort, never awaited by the caller:
 * a failed email is logged and never undoes or delays the order change itself.
 */
export function createOrderNotifier(store, mailer, appUrl) {
  return (order, kind) => {
    const user = store.users.find((u) => u.id === order.userId);
    const mail = user?.email && orderEmail(store, order, kind, appUrl);
    if (!mail) return;
    const text = `Hi ${user.fullName},\n\n${mail.body}\n\nSee your order: ${mail.link}\n\nBettaHub`;
    mailer.sendEmail({ to: user.email, name: user.fullName, subject: mail.subject, text })
      .catch((err) => console.error(`[mail] ${kind} email for order ${order.number} not sent: ${err.message}`));
  };
}

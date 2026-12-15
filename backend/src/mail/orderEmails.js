import { isLink, publicOrder } from '../routes/orders.js';

const peso = (n) => `₱${n.toLocaleString('en-PH')}`;

/** Subject and body for one order update, or null if this kind is not emailed. */
export function orderEmail(store, order, kind, appUrl) {
  const o = publicOrder(store, order);
  const link = `${appUrl}/account/orders/${o.number}`;
  const items = o.items.map((i) => `  ${i.quantity} × ${i.name}  ${peso(i.lineTotal)}`).join('\n');
  // Lalamove gives a live-map link instead of a tracking number.
  const track = isLink(o.trackingNumber) ? `Watch the delivery live on the map: ${o.trackingNumber}`
    : `Tracking number: ${o.trackingNumber}.${o.shippingMethod?.trackingUrl ? `\nTrack it: ${o.shippingMethod.trackingUrl}` : ''}`;
  if (kind === 'placed') {
    return {
      subject: `We received your BettaHub order ${o.number}`,
      body: `Thank you for your order. Your lots are held for you.\n\nOrder: ${o.number}\n${items}\nShipping: ${peso(o.shippingFee)} (${o.shippingMethod?.provider ?? 'courier'})\nTotal: ${peso(o.total)}\n\nPaying by QR, GCash or bank transfer: pay from your order page and send us the reference number. Unpaid orders are cancelled after 24 hours.\nCash on delivery: pay the courier when your order arrives.`,
      link,
    };
  }
  if (kind === 'paid') {
    const paidOn = new Date(o.payment?.paidAt ?? Date.now()).toLocaleDateString('en-PH', { dateStyle: 'long', timeZone: 'Asia/Manila' });
    return {
      subject: `Receipt: BettaHub order ${o.number} is paid and confirmed`,
      body: `RECEIPT\nOrder: ${o.number}\nAmount paid: ${peso(o.total)}\nDate: ${paidOn}${o.paymentReference ? `\nReference: ${o.paymentReference}` : ''}\n\n${items}\n\nWe're getting your order ready and will email you when it ships, with a link to track it.\nDelivery: ${o.shippingMethod?.provider ?? 'courier'}, ${o.shippingMethod?.etaText ?? ''}`.trimEnd(),
      link,
    };
  }
  if (kind === 'shipped') {
    const courier = o.shippingMethod?.provider ?? 'the courier';
    return {
      subject: `Your BettaHub order ${o.number} has shipped`,
      body: `Your order is on its way with ${courier}. ${track}\n\nPlease have someone ready to receive it: live fish should go into their tank soon after they arrive.`,
      link,
    };
  }
  if (kind === 'out_for_delivery') {
    return {
      subject: `Your BettaHub order ${o.number} arrives today`,
      body: `Your order is out for delivery with ${o.shippingMethod?.provider ?? 'the courier'}.${o.trackingNumber ? `\n${track}` : ''}\n\nPlease be home to receive it: live fish should go into their tank soon after they arrive.`,
      link,
    };
  }
  if (kind === 'delivered') {
    const reviewLinks = o.items
      .map((i) => ({ name: i.name, slug: store.products.find((p) => p.id === i.productId)?.slug }))
      .filter((i) => i.slug)
      .map((i) => `  ${i.name}: ${appUrl}/shop/${i.slug}#reviews-title`).join('\n');
    return {
      subject: `Your BettaHub order ${o.number} was delivered`,
      body: `We hope your new arrivals are settling in. If anything is wrong, for example a fish arrived dead or not as described, you can request a refund from your order page.${reviewLinks ? `\n\nA short review helps other keepers choose:\n${reviewLinks}` : ''}`,
      link,
    };
  }
  if (kind === 'review_reminder') {
    const reviewed = new Set(store.reviews.filter((r) => r.userId === order.userId).map((r) => r.productId));
    const links = o.items
      .filter((i) => !reviewed.has(i.productId))
      .map((i) => ({ name: i.name, slug: store.products.find((p) => p.id === i.productId)?.slug }))
      .filter((i) => i.slug)
      .map((i) => `  ${i.name}: ${appUrl}/shop/${i.slug}#reviews-title`).join('\n');
    if (!links) return null;
    return {
      subject: `How are your new bettas settling in? (order ${o.number})`,
      body: `It's been a few days since your order arrived. We hope everything is swimming well.\n\nIf you have a minute, a short review helps other keepers choose, and helps us keep improving:\n${links}\n\nIf something is not right, you can request a refund from your order page.`,
      link,
    };
  }
  if (kind === 'cancelled') {
    const last = o.statusHistory?.at(-1) ?? {};
    const why = last.reason === 'payment_expired' ? 'The payment was not completed in time, so the items went back on sale.' : `We've cancelled this order.${last.note ? ` Reason: ${last.note}` : ''}`;
    const refund = o.paymentStatus === 'refund_due' ? `\n\nYou paid ${peso(o.total)}. We owe you a refund and will email you once it's sent.` : '';
    return { subject: `Your BettaHub order ${o.number} was cancelled`, body: `${why}${refund}`, link };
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

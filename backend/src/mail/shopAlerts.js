const peso = (n) => `₱${Number(n).toLocaleString('en-PH')}`;
const manila = (iso) => new Date(iso).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila' });

/**
 * Returns alert(kind, thing): emails the shop's own address (Admin → Store) about something to act on, with a
 * link to it in the admin. Best effort and never awaited: a failed email is logged, the buyer's action stands.
 */
export function createShopAlerts(store, mailer, appUrl) {
  const who = (userId) => {
    const u = store.users.find((x) => x.id === userId);
    return u ? `${u.fullName} <${u.email}>` : 'a customer';
  };
  const ALERTS = {
    order: (o) => [`New order ${o.number}: ${peso(o.total)}`,
      `${who(o.userId)} placed order ${o.number}.\n\n${o.items.map((i) => `  ${i.quantity} × ${i.name}`).join('\n')}\nTotal: ${peso(o.total)}\nShip to: ${o.shippingAddress.city}, ${o.shippingAddress.province}`,
      `/admin/orders/${o.number}`],
    cod: (o) => [`Order ${o.number} is cash on delivery: ready to pack`,
      `${who(o.userId)} chose cash on delivery for order ${o.number} (${peso(o.total)}). The courier collects the payment.`,
      `/admin/orders/${o.number}`],
    payment_sent: (o) => [`Check payment for order ${o.number}: ${peso(o.total)}`,
      `${who(o.userId)} says they paid order ${o.number}.\nReference: ${o.paymentReference}\n\nCheck that ${peso(o.total)} arrived, then mark the order paid.`,
      `/admin/orders/${o.number}`],
    appointment: (a) => [`New booking ${a.number}: ${manila(a.startsAt)}`,
      `${who(a.userId)} booked ${a.type} for ${manila(a.startsAt)}.${a.notes ? `\nNotes: ${a.notes}` : ''}`,
      '/admin/appointments'],
    refund: (r) => [`Refund request ${r.number}: ${peso(r.requestedAmount)}`,
      `${who(r.userId)} asked for a refund of ${peso(r.requestedAmount)} on order ${store.orders.find((o) => o.id === r.orderId)?.number ?? ''}.\nReason: ${r.reason}${r.details ? `\n${r.details}` : ''}`,
      '/admin/refunds'],
    // Never the words or files themselves: those stay sealed on the site.
    chat: (c) => [`New chat message from ${who(c.userId).split(' <')[0]}`,
      `${who(c.userId)} sent you a message on the website. Reply from the Inbox.`,
      `/admin/messages?chat=${c.userId}`],
    message: (m) => [`New message from ${m.name}`,
      `${m.name} <${m.email}> wrote through the contact form:${m.subject ? `\nSubject: ${m.subject}` : ''}\n\n${m.message}`,
      '/admin/messages'],
  };
  return (kind, thing) => {
    const to = store.storeInfo?.email;
    if (!to) return;
    const [subject, body, path] = ALERTS[kind](thing);
    mailer.sendEmail({ to, name: store.storeInfo.name || 'BettaHub', subject: `[BettaHub] ${subject}`, text: `${body}\n\nOpen it in Admin: ${appUrl}${path}` })
      .catch((err) => console.error(`[mail] shop alert "${kind}" not sent: ${err.message}`));
  };
}

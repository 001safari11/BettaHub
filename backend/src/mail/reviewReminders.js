const DAY = 24 * 60 * 60 * 1000;

/** When the order was marked delivered, from its status history. */
const deliveredAt = (o) => Date.parse(o.statusHistory?.findLast((h) => h.status === 'delivered')?.at ?? '');

/**
 * Emails a review reminder for orders delivered 3 to 7 days ago that still have an item the buyer has not
 * reviewed, once per order. Older orders are left alone, so turning this on never mails last month's buyers.
 * Returns how many reminders were sent.
 */
export async function remindReviews(store, writes, notify, now = new Date()) {
  let sent = 0;
  for (const o of store.orders) {
    const age = now.getTime() - deliveredAt(o);
    if (o.status !== 'delivered' || o.reviewRemindedAt || !(age >= 3 * DAY && age < 7 * DAY)) continue;
    const reviewed = new Set(store.reviews.filter((r) => r.userId === o.userId).map((r) => r.productId));
    if (o.items.every((i) => reviewed.has(i.productId))) continue;
    // Claimed in the database first, so a second server or a restart never sends it twice.
    if (!(await writes.markReviewReminded(o, now.toISOString()))) continue;
    o.reviewRemindedAt = now.toISOString();
    notify(o, 'review_reminder');
    sent++;
  }
  return sent;
}

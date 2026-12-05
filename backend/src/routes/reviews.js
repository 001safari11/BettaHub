import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';

const reviewBody = z.object({
  rating: z.number({ error: 'Choose 1 to 5 stars.' }).int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  body: z.string().trim().min(10, 'Write at least a sentence (10 characters).').max(1000),
});

/** Star ratings of the shop (per delivered order) and of the website: a comment is optional. */
const ratingBody = (max) => z.object({
  rating: z.number({ error: 'Choose 1 to 5 stars.' }).int().min(1, 'Choose 1 to 5 stars.').max(5, 'Choose 1 to 5 stars.'),
  body: z.string().trim().max(max).default(''),
});
const RATING_KINDS = ['shop', 'site'];
/** Average and count of the visible ratings of one kind; average to one decimal. */
const ratingSummary = (list) => ({
  count: list.length,
  average: list.length ? Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10 : null,
});

/** "Demo Customer" -> "Demo C." so reviews never show a full name. */
const displayName = (fullName) => {
  const [first, ...rest] = fullName.trim().split(/\s+/);
  return rest.length ? `${first} ${rest.at(-1)[0].toUpperCase()}.` : first;
};

/** Product ids this user has received in a delivered order. */
const deliveredProductIds = (store, userId) => new Set(
  store.orders.filter((o) => o.userId === userId && o.status === 'delivered').flatMap((o) => o.items.map((i) => i.productId)),
);

const productName = (store, id) => store.products.find((p) => p.id === id)?.name ?? 'Removed product';

export function reviewsRouter(store, config, writes) {
  const router = Router();
  const customer = [requireAuth(config), requireRole('customer')];
  const admin = [requireAuth(config), requireRole('admin')];

  router.post('/products/:slug/reviews', ...customer, async (req, res) => {
    const product = store.products.find((p) => p.slug === req.params.slug && p.status === 'active');
    if (!product) throw new AppError(404, 'NOT_FOUND', 'We could not find that product.');
    const body = parse(reviewBody, req.body);
    if (!deliveredProductIds(store, req.user.id).has(product.id)) {
      throw new AppError(403, 'NOT_PURCHASED', 'You can review a product once an order containing it has been delivered.');
    }
    if (store.reviews.some((r) => r.productId === product.id && r.userId === req.user.id)) {
      throw new AppError(409, 'ALREADY_REVIEWED', "You've already reviewed this product.");
    }
    const user = store.users.find((u) => u.id === req.user.id);
    const review = {
      id: `rev-${randomUUID()}`,
      productId: product.id,
      userId: user.id,
      authorName: displayName(user.fullName),
      rating: body.rating,
      body: body.body,
      status: 'approved', // published at once; admins hide what breaks the rules
      sample: false,
      moderationNote: null,
      createdAt: new Date().toISOString(),
    };
    await writes.insertReview(review); // one per product per customer is enforced there too
    store.reviews.push(review);
    const { userId: _u, ...pub } = review;
    res.status(201).json({ review: pub });
  });

  router.get('/account/reviews', requireAuth(config), (req, res) => {
    const mine = store.reviews.filter((r) => r.userId === req.user.id && !r.sample);
    const reviewed = new Set(store.reviews.filter((r) => r.userId === req.user.id).map((r) => r.productId));
    const reviewable = [...deliveredProductIds(store, req.user.id)]
      .filter((id) => !reviewed.has(id))
      .map((id) => store.products.find((p) => p.id === id && p.status === 'active'))
      .filter(Boolean)
      .map((p) => ({ productId: p.id, slug: p.slug, name: p.name }));
    res.json({
      items: mine.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(({ userId: _u, ...r }) => ({ ...r, productName: productName(store, r.productId), productSlug: store.products.find((p) => p.id === r.productId)?.slug })),
      reviewable,
    });
  });

  router.get('/admin/reviews', ...admin, (req, res) => {
    const q = parse(z.object({ status: z.enum(['approved', 'hidden']).optional() }), req.query);
    const items = store.reviews
      .filter((r) => !q.status || r.status === q.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ userId: _u, ...r }) => ({ ...r, productName: productName(store, r.productId) }));
    res.json({ items, total: items.length });
  });

  router.patch('/admin/reviews/:id', ...admin, async (req, res) => {
    const review = store.reviews.find((r) => r.id === req.params.id);
    if (!review) throw new AppError(404, 'NOT_FOUND', 'No review with that id.');
    const body = parse(z.object({ status: z.enum(['approved', 'hidden']), note: z.string().trim().max(300).optional() }), req.body);
    const changes = { status: body.status, moderationNote: body.status === 'hidden' ? body.note ?? null : null };
    await writes.updateReview({ ...review, ...changes });
    Object.assign(review, changes);
    const { userId: _u, ...pub } = review;
    res.json({ review: { ...pub, productName: productName(store, review.productId) } });
  });

  // The buyer rates the whole shop experience, once per delivered order.
  router.post('/account/orders/:number/rating', ...customer, async (req, res) => {
    const order = store.orders.find((o) => o.number === req.params.number && o.userId === req.user.id);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'We could not find that order.');
    if (order.status !== 'delivered') throw new AppError(409, 'NOT_DELIVERED', 'You can rate the shop once your order has been delivered.');
    if (store.ratings.some((r) => r.kind === 'shop' && r.orderId === order.id)) throw new AppError(409, 'ALREADY_RATED', "You've already rated this order.");
    const body = parse(ratingBody(1000), req.body);
    const user = store.users.find((u) => u.id === req.user.id);
    const rating = {
      id: `rat-${randomUUID()}`, kind: 'shop', userId: user.id, orderId: order.id, authorName: displayName(user.fullName),
      rating: body.rating, body: body.body, status: 'approved', createdAt: new Date().toISOString(),
    };
    await writes.insertRating(rating); // one per order is enforced there too
    store.ratings.push(rating);
    res.status(201).json({ rating: { rating: rating.rating, body: rating.body, createdAt: rating.createdAt } });
  });

  // Anyone may rate the website itself; only the shop sees these. Rate-limited in app.js.
  router.post('/site-rating', async (req, res) => {
    const body = parse(ratingBody(500), req.body);
    const rating = {
      id: `rat-${randomUUID()}`, kind: 'site', userId: null, orderId: null, authorName: '',
      rating: body.rating, body: body.body, status: 'approved', createdAt: new Date().toISOString(),
    };
    await writes.insertRating(rating);
    store.ratings.push(rating);
    res.status(201).json({ ok: true });
  });

  router.get('/admin/ratings', ...admin, (req, res) => {
    const q = parse(z.object({ kind: z.enum(RATING_KINDS).optional() }), req.query);
    const visible = (kind) => store.ratings.filter((r) => r.kind === kind && r.status === 'approved');
    const items = store.ratings
      .filter((r) => !q.kind || r.kind === q.kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ userId: _u, orderId, ...r }) => ({ ...r, orderNumber: store.orders.find((o) => o.id === orderId)?.number ?? null }));
    res.json({ items, summary: { shop: ratingSummary(visible('shop')), site: ratingSummary(visible('site')) } });
  });

  router.patch('/admin/ratings/:id', ...admin, async (req, res) => {
    const rating = store.ratings.find((r) => r.id === req.params.id);
    if (!rating) throw new AppError(404, 'NOT_FOUND', 'No rating with that id.');
    const { status } = parse(z.object({ status: z.enum(['approved', 'hidden']) }), req.body);
    await writes.updateRating({ ...rating, status });
    rating.status = status;
    res.json({ rating: { id: rating.id, status } });
  });

  // Contact inbox
  router.get('/admin/messages', ...admin, (req, res) => {
    const q = parse(z.object({ status: z.enum(['new', 'handled']).optional() }), req.query);
    const items = store.contactMessages
      .filter((m) => !q.status || m.status === q.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ items, total: items.length });
  });

  router.patch('/admin/messages/:id', ...admin, async (req, res) => {
    const message = store.contactMessages.find((m) => m.id === req.params.id);
    if (!message) throw new AppError(404, 'NOT_FOUND', 'No message with that id.');
    const { status } = parse(z.object({ status: z.enum(['new', 'handled']) }), req.body);
    const changes = {
      status,
      handledAt: status === 'handled' ? new Date().toISOString() : null,
      handledBy: status === 'handled' ? req.user.id : null,
    };
    await writes.updateMessage({ ...message, ...changes });
    Object.assign(message, changes);
    res.json({ message });
  });

  return router;
}

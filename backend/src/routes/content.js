import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse } from '../validate.js';
import { AppError } from '../errors.js';

const contactBody = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  subject: z.string().trim().max(120).default(''),
  message: z.string().trim().min(5, 'Write at least a few words.').max(2000),
});

export const QR_SLOTS = 6;

/** The shop's QR codes in slot order: [{ slot, label, url }]; ?v= changes with each upload, so a URL may be cached for good. */
export function qrCodes(store) {
  return Array.from({ length: QR_SLOTS }, (_, slot) => {
    const qr = store.storeImages?.get(`qr${slot}`);
    return qr && { slot, label: qr.label, url: `/api/store-images/qr${slot}?v=${Date.parse(qr.at)}` };
  }).filter(Boolean);
}

/** Store info plus the QR codes buyers can scan. */
export function publicStoreInfo(store) {
  return { ...store.storeInfo, payment: { ...store.storeInfo.payment, qrs: qrCodes(store) } };
}

export function contentRouter(store, writes, alertShop = () => {}) {
  const router = Router();

  router.get('/store-info', (_req, res) => res.json(publicStoreInfo(store)));
  router.get('/store-images/:key', (req, res) => {
    const image = store.storeImages?.get(req.params.key);
    if (!image) throw new AppError(404, 'NOT_FOUND', 'No such image.');
    res.set('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.type(image.contentType).send(image.data);
  });
  router.get('/faqs', (_req, res) => res.json({ items: store.faqs }));
  // The newest good reviews from real buyers; the sample quotes only while there are none (never mixed in with real ones).
  router.get('/testimonials', (_req, res) => {
    // Shop ratings with a comment count as reviews of the shop.
    const shop = (store.ratings ?? [])
      .filter((r) => r.kind === 'shop' && r.status === 'approved' && r.rating >= 4 && r.body.trim().length >= 20)
      .map((r) => ({ ...r, shop: true }));
    const real = [...store.reviews.filter((r) => r.status === 'approved' && !r.sample && r.rating >= 4 && r.body?.trim().length >= 20), ...shop]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3)
      .map((r) => {
        const product = !r.shop && store.products.find((p) => p.id === r.productId && p.status === 'active'); // no link to a hidden lot
        const role = product ? `Bought ${product.name}` : r.shop ? 'Rated the shop' : 'Verified buyer';
        return { id: r.id, quote: r.body, name: r.authorName, role, productSlug: product?.slug ?? null, rating: r.rating };
      });
    if (real.length) return res.json({ sample: false, items: real });
    res.json({ sample: true, items: store.testimonials.map((t) => ({ ...t, sample: true })) });
  });
  // Only codes the shop chose to advertise; any other active code still works when typed in the cart.
  router.get('/promo-codes', (_req, res) => res.json({
    items: store.promoCodes.filter((c) => c.active && c.showOnHome)
      .map(({ code, type, value, minSubtotal, description }) => ({ code, type, value, minSubtotal, description })),
  }));
  router.get('/shipping-methods', (_req, res) => res.json({ items: store.shippingMethods.filter((m) => m.active) }));

  router.post('/contact', async (req, res) => {
    const body = parse(contactBody, req.body);
    const message = { id: `msg-${randomUUID()}`, ...body, status: 'new', createdAt: new Date().toISOString() };
    await writes.insertMessage(message);
    store.contactMessages.push(message);
    alertShop('message', message);
    res.status(201).json({ message: 'Thanks! We usually reply within one business day.' });
  });

  return router;
}

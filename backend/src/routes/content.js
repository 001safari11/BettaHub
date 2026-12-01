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

/** Store info plus the QR Ph code's address; ?v= changes with each upload, so it may be cached for good. */
export function publicStoreInfo(store) {
  const qr = store.storeImages?.get('qrph');
  if (!qr) return store.storeInfo;
  return { ...store.storeInfo, payment: { ...store.storeInfo.payment, qrphUrl: `/api/store-images/qrph?v=${Date.parse(qr.at)}` } };
}

export function contentRouter(store, writes) {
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
    const real = store.reviews
      .filter((r) => r.status === 'approved' && !r.sample && r.rating >= 4 && r.body?.trim().length >= 20)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 3)
      .map((r) => {
        const product = store.products.find((p) => p.id === r.productId && p.status === 'active'); // no link to a hidden lot
        return { id: r.id, quote: r.body, name: r.authorName, role: product ? `Bought ${product.name}` : 'Verified buyer', productSlug: product?.slug ?? null, rating: r.rating };
      });
    if (real.length) return res.json({ sample: false, items: real });
    res.json({ sample: true, items: store.testimonials.map((t) => ({ ...t, sample: true })) });
  });
  router.get('/shipping-methods', (_req, res) => res.json({ items: store.shippingMethods.filter((m) => m.active) }));

  router.post('/contact', async (req, res) => {
    const body = parse(contactBody, req.body);
    const message = { id: `msg-${randomUUID()}`, ...body, status: 'new', createdAt: new Date().toISOString() };
    await writes.insertMessage(message);
    store.contactMessages.push(message);
    res.status(201).json({ message: 'Thanks! We usually reply within one business day.' });
  });

  return router;
}

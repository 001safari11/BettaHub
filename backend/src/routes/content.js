import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse } from '../validate.js';

const contactBody = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  subject: z.string().trim().max(120).default(''),
  message: z.string().trim().min(5, 'Write at least a few words.').max(2000),
});

export function contentRouter(store, writes) {
  const router = Router();

  router.get('/store-info', (_req, res) => res.json(store.storeInfo));
  router.get('/faqs', (_req, res) => res.json({ items: store.faqs }));
  router.get('/testimonials', (_req, res) => res.json({ items: store.testimonials.map((t) => ({ ...t, sample: true })) }));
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

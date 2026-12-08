import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../validate.js';
import { createChatAssistant } from '../chat/assistant.js';
import { publicStoreInfo } from './content.js';

const chatBody = z.object({ message: z.string().trim().min(1, 'Type a question.').max(500, 'Keep it under 500 characters.') });

export function chatRouter(store, payments = { mode: 'unavailable' }) {
  const router = Router();
  // Online payment is offered only when it takes real money (or the local demo stands in for it).
  const onlinePayment = payments.mode === 'demo' || (payments.mode === 'xendit' && Boolean(payments.live));
  router.post('/chat', (req, res) => {
    const { message } = parse(chatBody, req.body);
    // Built per question so FAQ, hours, payment or delivery changes show at once.
    const assistant = createChatAssistant({ faqs: store.faqs, storeInfo: publicStoreInfo(store), shippingMethods: store.shippingMethods, onlinePayment });
    res.json(assistant.answer(message));
  });
  return router;
}

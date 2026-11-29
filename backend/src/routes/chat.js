import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../validate.js';
import { createChatAssistant } from '../chat/assistant.js';

const chatBody = z.object({ message: z.string().trim().min(1, 'Type a question.').max(500, 'Keep it under 500 characters.') });

export function chatRouter(store) {
  const router = Router();
  router.post('/chat', (req, res) => {
    const { message } = parse(chatBody, req.body);
    // Built per question so FAQ, hours or delivery changes show at once.
    const assistant = createChatAssistant({ faqs: store.faqs, storeInfo: store.storeInfo, shippingMethods: store.shippingMethods });
    res.json(assistant.answer(message));
  });
  return router;
}

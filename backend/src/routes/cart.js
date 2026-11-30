import { Router } from 'express';
import { z } from 'zod';
import { parse } from '../validate.js';
import { photoUrl } from './catalog.js';

const quoteBody = z.object({
  items: z.array(z.object({
    productId: z.string().max(40),
    quantity: z.number().int().min(1).max(99),
  })).max(50),
  shippingMethodId: z.string().max(40).optional(),
  promoCode: z.string().trim().max(30).optional(),
});

const peso = (n) => `₱${n.toLocaleString('en-PH')}`;

/** Server-side price calculation. Client prices are never read. */
export function quoteCart(store, input) {
  const lines = [];
  const issues = [];
  for (const { productId, quantity } of input.items) {
    const p = store.products.find((x) => x.id === productId);
    if (!p || p.status !== 'active') {
      issues.push({ productId, code: 'UNAVAILABLE', message: 'This item is no longer sold.', available: 0 });
      continue;
    }
    if (p.stock === 0) issues.push({ productId, code: 'OUT_OF_STOCK', message: `${p.name} is sold out.`, available: 0 });
    else if (quantity > p.stock) issues.push({ productId, code: 'INSUFFICIENT_STOCK', message: `Only ${p.stock} left of ${p.name}.`, available: p.stock });
    lines.push({ productId, slug: p.slug, name: p.name, sku: p.sku, type: p.type, art: p.art ?? null, supply: p.supply ?? null, photo: photoUrl(store, p.id), unitPrice: p.price, quantity, lineTotal: p.price * quantity, stock: p.stock });
  }
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);

  let discount = 0;
  let promo = null;
  let promoError = null;
  if (input.promoCode) {
    const code = store.promoCodes.find((c) => c.code === input.promoCode.toUpperCase());
    if (!code || !code.active) promoError = 'That promo code is not valid.';
    else if (subtotal < code.minSubtotal) promoError = `${code.code} needs a subtotal of at least ${peso(code.minSubtotal)}.`;
    else {
      discount = code.type === 'percent' ? Math.round((subtotal * code.value) / 100) : Math.min(code.value, subtotal);
      promo = { code: code.code, description: code.description };
    }
  }

  const method = input.shippingMethodId && store.shippingMethods.find((m) => m.id === input.shippingMethodId && m.active);
  const shippingFee = method && lines.length ? method.fee : 0;
  const shippingMethod = method ? { id: method.id, provider: method.provider, name: method.name, fee: method.fee, etaText: method.etaText } : null;

  return {
    lines, issues, subtotal, discount, promo, promoError, shippingFee, shippingMethod,
    total: subtotal - discount + shippingFee,
    canCheckout: lines.length > 0 && issues.length === 0 && Boolean(method),
  };
}

export function cartRouter(store) {
  const router = Router();
  router.post('/cart/quote', (req, res) => {
    res.json(quoteCart(store, parse(quoteBody, req.body)));
  });
  return router;
}

import { isOnline } from './visits.js';
import express, { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { parse, patchOf } from '../validate.js';
import { requireAuth, requireRole } from './auth.js';
import { publicOrder } from './orders.js';
import { publicPayment } from './payments.js';
import { photoSlots } from './catalog.js';
import { publicStoreInfo, QR_SLOTS } from './content.js';
import { cancelOrder } from '../payments/settle.js';
import { lastCourier, orderChanged, promoTaken } from '../db/writes.js';
import { shopDate } from '../appointments/schedule.js';

// Allowed order status changes. Shipping only happens after payment
// (an order reaches "processing" when it is paid).
export const NEXT_STATUS = {
  pending: ['cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
  delivered: [],
  cancelled: [],
};

const TAILS = ['halfmoon', 'plakat', 'crowntail', 'veiltail', 'doubletail', 'delta', 'spadetail'];
const ICONS = ['tank', 'bowl', 'food', 'bottle', 'leaf', 'box', 'heater'];
const hex = z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a color like #2f5fd0.');
const DEFAULT_ART = { body: '#c9ccd3', fin: '#6f86b8', edge: '#3f4f73' };

const productFields = {
  name: z.string().trim().min(2, 'Enter a name of at least 2 characters.').max(80),
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,20}$/, 'Use 3–20 letters, numbers or dashes.'),
  categoryId: z.string().min(1, 'Choose a category.'),
  type: z.enum(['fish', 'supply'], { error: 'Choose fish or supply.' }),
  price: z.number({ error: 'Enter a price.' }).int('Use whole pesos.').min(1, 'Price must be at least ₱1.').max(1_000_000),
  stock: z.number({ error: 'Enter the stock.' }).int('Stock must be a whole number.').min(0, 'Stock cannot be negative.').max(9999),
  description: z.string().trim().max(1000).default(''),
  featured: z.boolean().default(false),
  bestSeller: z.boolean().default(false),
  status: z.enum(['active', 'inactive']),
  fish: z.object({
    tail: z.enum(TAILS, { error: 'Choose a tail type.' }),
    color: z.string().trim().min(1, 'Enter the color.').max(60),
    sex: z.enum(['male', 'female', 'pair'], { error: 'Choose the sex.' }),
    ageMonths: z.number().int().min(0).max(60),
    sizeCm: z.number().min(0).max(15),
  }).nullable(),
  supply: z.object({
    icon: z.enum(ICONS),
    unit: z.string().trim().min(1).max(20),
  }).nullable(),
  art: z.object({ body: hex, fin: hex, edge: hex }).nullable(),
};

const createSchema = z.object({ ...productFields, status: productFields.status.default('active'), fish: productFields.fish.optional(), supply: productFields.supply.optional(), art: productFields.art.optional() });
const updateSchema = patchOf(z.object(productFields));

/** Validate a product body, including the fish/supply detail its type needs, reporting every field at once. */
function validateProduct(store, schema, body, existing) {
  const result = schema.safeParse(body);
  const fields = {};
  if (!result.success) for (const i of result.error.issues) fields[i.path.join('.') || '_'] ??= i.message;
  const merged = { ...existing, ...(result.success ? result.data : body) };
  if (merged.type === 'fish' && !merged.fish && !Object.keys(fields).some((k) => k.startsWith('fish'))) fields.fish = 'Add the fish details: tail, color, sex, age and size.';
  if (merged.type === 'supply' && !merged.supply && !Object.keys(fields).some((k) => k.startsWith('supply'))) fields.supply = 'Add the supply icon and unit.';
  if (merged.categoryId && !store.categories.some((c) => c.id === merged.categoryId)) fields.categoryId ??= 'Choose a category.';
  if (Object.keys(fields).length) throw new AppError(400, 'VALIDATION', 'Please check the highlighted fields.', fields);
  return result.data;
}

const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
function uniqueSlug(list, base) {
  let slug = slugify(base);
  for (let n = 2; list.some((x) => x.slug === slug); n++) slug = `${slugify(base)}-${n}`;
  return slug;
}

const customerOf = (store, userId) => {
  const u = store.users.find((x) => x.id === userId);
  return u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
};

const SOCIAL_LABELS = { facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok' };
const text = (msg, max) => z.string({ error: msg }).trim().min(1, msg).max(max);

const storeInfoBody = z.object({
  name: text('Enter the shop name.', 60),
  tagline: z.string().trim().max(120).default(''),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  phone: text('Enter a phone number.', 40),
  address: text('Enter the address.', 200),
  hours: text('Enter your opening hours.', 120),
  social: z.array(z.object({
    platform: z.enum(Object.keys(SOCIAL_LABELS), { error: 'Choose Facebook, Instagram or TikTok.' }),
    url: z.string().trim().max(300).regex(/^https:\/\/\S+$/, 'Use the full https:// link to the page.'),
  })).max(3).default([]),
  // How buyers can pay outside online checkout; empty fields are not offered.
  payment: z.object({
    gcashName: z.string().trim().max(60).default(''),
    gcashNumber: z.string().trim().max(20).default(''),
    bankName: z.string().trim().max(60).default(''),
    bankAccountName: z.string().trim().max(60).default(''),
    bankAccountNumber: z.string().trim().max(40).default(''),
    // Several accounts (BDO, BPI, MariBank…); the single bank* fields above are the older form of the first one.
    banks: z.array(z.object({
      bankName: text('Enter the bank name.', 60),
      accountName: z.string().trim().max(60).default(''),
      accountNumber: text('Enter the account number.', 40),
    })).max(6, 'Up to 6 bank accounts.').default([]),
    cod: z.boolean().default(false),
  }).default({}),
});

const faqBody = z.object({
  topic: z.string().trim().max(40).default(''),
  question: z.string().trim().min(5, 'Write the question (at least 5 characters).').max(200),
  answer: z.string().trim().min(5, 'Write the answer (at least 5 characters).').max(2000),
});

/** The image type from the file's first bytes, or null if it is not a JPEG, PNG, WebP or GIF. */
export function imageType(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  if (b.length > 6 && /^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'image/gif';
  return null;
}

const peso = (message) => z.number({ error: message }).int('Use whole pesos.');
const promoBody = z.object({
  // Customers type codes in any case; they are stored and matched in capitals.
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, 'Use 3–20 letters and numbers, no spaces.'),
  type: z.enum(['percent', 'fixed'], { error: 'Choose percent off or pesos off.' }),
  value: peso('Enter the discount.').min(1, 'The discount must be at least 1.').max(100_000),
  minSubtotal: peso('Enter the minimum subtotal, or 0.').min(0, 'The minimum cannot be negative.').max(1_000_000).default(0),
  description: z.string().trim().min(1, 'Describe the offer for customers.').max(120),
  active: z.boolean().default(true),
  showOnHome: z.boolean().default(false), // advertised in the home page's promo banner
});
const checkPercent = (p) => {
  if (p.type === 'percent' && p.value > 100) throw new AppError(400, 'VALIDATION', 'Please check the highlighted fields.', { value: 'A percent discount can be at most 100.' });
  return p;
};

const shippingBody = z.object({
  name: z.string().trim().min(1, 'Enter the service name.').max(80).optional(),
  fee: z.number({ error: 'Enter the fee.' }).int('Use whole pesos.').min(0, 'The fee cannot be negative.').max(10_000).optional(),
  etaText: z.string().trim().min(1, 'Say how long delivery takes.').max(80).optional(),
  coverage: z.string().trim().max(120).optional(),
  active: z.boolean().optional(),
  // Empty clears it. Otherwise an https page with {tracking} where the tracking number goes.
  trackingUrlTemplate: z.union([
    z.literal('').transform(() => null),
    z.string().trim().max(300).regex(/^https:\/\/\S*\{tracking\}\S*$/, 'Use an https:// link with {tracking} where the number goes.'),
  ]).optional(),
});

// A courier's tracking number, or for Lalamove the rider's https:// live-map link.
const tracking = z.string().trim().max(400).refine((s) => s.length <= 40 || /^https:\/\/\S+$/.test(s),
  'Enter the tracking number, or paste the full https:// live-map link from Lalamove.');

const statusBody = z.object({
  status: z.enum(Object.keys(NEXT_STATUS)),
  trackingNumber: tracking.optional(),
  note: z.string().trim().max(500).optional(),
});
const qrLabelBody = z.object({ label: z.string({ error: 'Name this QR code, like BPI or QR Ph.' }).trim().min(1, 'Name this QR code, like BPI or QR Ph.').max(40) });
const paidBody = z.object({ reference: z.string().trim().min(3, 'Enter the GCash or bank reference number.').max(60) });
const locationBody = z.object({ place: z.string().trim().min(2, 'Enter the town or city the parcel is in.').max(120) });
const trackingBody = z.object({ trackingNumber: tracking.pipe(z.string().min(3, 'Enter the tracking number.')) });
const stockBody = z.object({
  change: z.number().int().refine((n) => n !== 0, 'Enter a change other than 0.'),
  reason: z.string().trim().min(2, 'Say why the stock changed.').max(200),
});
const categoryBody = z.object({
  name: z.string().trim().min(2).max(60),
  kind: z.enum(['fish', 'supply']),
  description: z.string().trim().max(300).default(''),
});
const listQuery = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.string().max(30).optional(),
  paymentStatus: z.string().max(30).optional(),
  categoryId: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const salesQuery = z.object({ month: z.string().regex(/^(all|\d{4}-(0[1-9]|1[0-2]))$/).optional() });
const page = (items, q) => ({ items: items.slice((q.page - 1) * q.limit, q.page * q.limit), total: items.length, page: q.page, limit: q.limit });
const has = (term, ...values) => !term || values.some((v) => v?.toString().toLowerCase().includes(term));

export function adminRouter(store, config, writes, notifyOrder = () => {}, announceFish = () => {}) {
  const router = Router();
  router.use('/admin', requireAuth(config), requireRole('admin'));

  const adminOrder = (o) => ({ ...publicOrder(store, o), customer: customerOf(store, o.userId), allowedNext: NEXT_STATUS[o.status] ?? [] });
  const findOrder = (number) => {
    const o = store.orders.find((x) => x.number === number);
    if (!o) throw new AppError(404, 'NOT_FOUND', 'No order with that number.');
    return o;
  };
  const findProduct = (id) => {
    const p = store.products.find((x) => x.id === id);
    if (!p) throw new AppError(404, 'NOT_FOUND', 'No product with that id.');
    return p;
  };

  // Orders
  router.get('/admin/orders', (req, res) => {
    const q = parse(listQuery, req.query);
    const term = q.search?.toLowerCase();
    const items = store.orders
      .filter((o) => (!q.status || o.status === q.status) && (!q.paymentStatus || o.paymentStatus === q.paymentStatus))
      .filter((o) => {
        const c = customerOf(store, o.userId);
        return has(term, o.number, o.trackingNumber, c?.fullName, c?.email, o.shippingAddress?.fullName);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(adminOrder);
    res.json(page(items, q));
  });

  // Sales: every checkout (all months, or one shop-time month) as a receipt, what the paid ones sold,
  // and each month's paid totals.
  router.get('/admin/sales', (req, res) => {
    const settings = store.appointmentSettings;
    const month = parse(salesQuery, req.query).month ?? 'all';
    const monthOf = (o) => shopDate(new Date(o.createdAt), settings).slice(0, 7);
    const receipts = store.orders
      .filter((o) => o.status !== 'cancelled' && (month === 'all' || monthOf(o) === month))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((o) => ({ ...adminOrder(o), month: monthOf(o) }));
    const paid = receipts.filter((o) => o.paymentStatus === 'paid');
    const byProduct = new Map();
    for (const o of paid) for (const i of o.items) {
      const row = byProduct.get(i.productId) ?? { productId: i.productId, name: i.name, sku: i.sku, quantity: 0, total: 0 };
      row.quantity += i.quantity;
      row.total += i.lineTotal;
      byProduct.set(i.productId, row);
    }
    const sold = [...byProduct.values()].sort((a, b) => b.total - a.total);
    const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
    const months = [...new Set(receipts.map((o) => o.month))].map((m) => {
      const rows = paid.filter((o) => o.month === m);
      return { month: m, orders: rows.length, pieces: rows.reduce((n, o) => n + sum(o.items, 'quantity'), 0), sales: sum(rows, 'total') };
    });
    res.json({
      month, receipts, sold, months,
      totals: { orders: paid.length, pieces: sum(sold, 'quantity'), items: sum(sold, 'total'), discount: sum(paid, 'discount'), shipping: sum(paid, 'shippingFee'), sales: sum(paid, 'total') },
    });
  });

  router.get('/admin/orders/:number', (req, res) => {
    const order = findOrder(req.params.number);
    const payments = store.payments.filter((p) => p.orderId === order.id).map((p) => publicPayment(store, p));
    res.json({ order: adminOrder(order), payments });
  });

  router.patch('/admin/orders/:number/status', async (req, res) => {
    const order = findOrder(req.params.number);
    const body = parse(statusBody, req.body);
    const allowed = NEXT_STATUS[order.status] ?? [];
    if (!allowed.includes(body.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', `A ${order.status} order can't become ${body.status}.`, undefined, { allowed });
    }
    if (body.status === 'shipped' && !body.trackingNumber && !order.trackingNumber) {
      throw new AppError(400, 'VALIDATION', 'Add the courier tracking number before marking it shipped.', { trackingNumber: 'Enter the tracking number.' });
    }
    if (body.status === 'cancelled' && order.paymentStatus === 'paid' && !body.note) {
      throw new AppError(400, 'VALIDATION', 'Say why this paid order is cancelled; the customer is owed a refund.', { note: 'Enter a reason.' });
    }

    const entry = { status: body.status, at: new Date().toISOString(), by: req.user.id, ...(body.note && { note: body.note }) };
    const trackingNumber = body.trackingNumber || order.trackingNumber;
    if (body.status === 'cancelled') {
      // Stock goes back on sale, open checkouts expire; a paid order is now owed a refund.
      await cancelOrder(store, writes, order, entry, order.paymentStatus === 'paid' ? 'refund_due' : order.paymentStatus, trackingNumber);
    } else {
      if (!(await writes.updateOrder({ ...order, status: body.status, trackingNumber }, entry, order))) throw orderChanged();
      order.status = body.status;
      order.statusHistory = [...(order.statusHistory ?? []), entry];
    }
    order.trackingNumber = trackingNumber;
    if (['shipped', 'out_for_delivery', 'delivered', 'cancelled'].includes(body.status)) notifyOrder(order, body.status);
    res.json({ order: adminOrder(order) });
  });

  router.patch('/admin/orders/:number/tracking', async (req, res) => {
    const order = findOrder(req.params.number);
    if (!['shipped', 'out_for_delivery'].includes(order.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', 'Tracking numbers can only be changed while the order is on its way.');
    }
    const { trackingNumber } = parse(trackingBody, req.body);
    if (!(await writes.updateOrder({ ...order, trackingNumber }, undefined, order))) throw orderChanged();
    order.trackingNumber = trackingNumber;
    res.json({ order: adminOrder(order) });
  });

  // Where the parcel is now, copied from the courier's tracking page. Kept as a history entry
  // (status unchanged, reason 'location'), so the buyer's map can put the truck there.
  router.post('/admin/orders/:number/location', async (req, res) => {
    const order = findOrder(req.params.number);
    if (!['shipped', 'out_for_delivery'].includes(order.status)) {
      throw new AppError(409, 'INVALID_TRANSITION', 'The parcel location can only be set while the order is on its way.');
    }
    const { place } = parse(locationBody, req.body);
    const entry = { status: order.status, at: new Date().toISOString(), by: req.user.id, note: place, reason: 'location' };
    if (!(await writes.updateOrder(order, entry, order))) throw orderChanged();
    order.statusHistory = [...(order.statusHistory ?? []), entry];
    res.json({ order: adminOrder(order) });
  });

  // Paid outside the site (GCash, bank transfer) while online payment is off or as a fallback.
  router.patch('/admin/orders/:number/paid', async (req, res) => {
    const order = findOrder(req.params.number);
    // Cash on delivery orders are already past pending and get marked paid once the courier remits.
    if (order.status === 'cancelled' || order.paymentStatus !== 'unpaid') {
      throw new AppError(409, 'NOT_PAYABLE', order.paymentStatus === 'paid' ? 'This order is already paid.' : 'Only an unpaid, open order can be marked paid.');
    }
    const { reference } = parse(paidBody, req.body);
    const status = order.status === 'pending' ? 'processing' : order.status;
    const changes = { status, paymentStatus: 'paid', paymentReference: reference };
    const entry = { status, at: new Date().toISOString(), by: req.user.id, note: 'Paid outside the site' };
    if (!(await writes.updateOrder({ ...order, ...changes }, entry, order))) throw orderChanged();
    Object.assign(order, changes);
    order.statusHistory = [...(order.statusHistory ?? []), entry];
    notifyOrder(order, 'paid');
    res.json({ order: adminOrder(order) });
  });

  // Products
  router.get('/admin/products', (req, res) => {
    const q = parse(listQuery, req.query);
    const term = q.search?.toLowerCase();
    const items = store.products
      .filter((p) => (!q.status || p.status === q.status) && (!q.categoryId || p.categoryId === q.categoryId))
      .filter((p) => has(term, p.name, p.sku, p.fish?.color))
      .sort((a, b) => a.lot - b.lot);
    res.json(page(items, q));
  });

  router.get('/admin/products/:id', (req, res) => {
    const product = findProduct(req.params.id);
    res.json({ product: { ...product, photos: photoSlots(store, product.id) }, stockMovements: store.stockMovements.filter((m) => m.productId === product.id).slice(-20).reverse() });
  });

  router.post('/admin/products', async (req, res) => {
    const data = validateProduct(store, createSchema, req.body);
    if (store.products.some((p) => p.sku === data.sku)) throw new AppError(409, 'SKU_TAKEN', 'Another product already uses that SKU.', { sku: 'Already used.' });
    const product = {
      id: `prd-${randomUUID()}`,
      lot: store.products.reduce((m, p) => Math.max(m, p.lot), 0) + 1,
      slug: uniqueSlug(store.products, data.name),
      ...data,
      fish: data.type === 'fish' ? data.fish : undefined,
      supply: data.type === 'supply' ? data.supply : undefined,
      art: data.type === 'fish' ? (data.art ?? DEFAULT_ART) : undefined,
      soldCount: 0,
      createdAt: new Date().toISOString(),
    };
    const movement = data.stock > 0
      ? { id: `stk-${randomUUID()}`, productId: product.id, change: data.stock, reason: 'Initial stock', by: req.user.id, at: product.createdAt }
      : null;
    // With a database, it picks the lot number and slug (another server may be adding products too).
    const saved = await writes.insertProduct(product, movement, slugify(data.name));
    product.lot = saved.lot ?? product.lot;
    product.slug = saved.slug ?? product.slug;
    store.products.push(product);
    if (movement) store.stockMovements.push(movement);
    announceFish(product);
    res.status(201).json({ product });
  });

  router.patch('/admin/products/:id', async (req, res) => {
    const product = findProduct(req.params.id);
    const data = validateProduct(store, updateSchema, req.body, product);
    if (data.sku && store.products.some((p) => p.sku === data.sku && p.id !== product.id)) {
      throw new AppError(409, 'SKU_TAKEN', 'Another product already uses that SKU.', { sku: 'Already used.' });
    }
    const movement = data.stock !== undefined && data.stock !== product.stock
      ? { id: `stk-${randomUUID()}`, productId: product.id, change: data.stock - product.stock, reason: 'Edited in product form', by: req.user.id, at: new Date().toISOString() }
      : null;
    // A product switched between fish and supply drops the details of its old type.
    const next = { ...product, ...data };
    if (next.type === 'supply') { delete next.fish; delete next.art; }
    if (next.type === 'fish') delete next.supply;
    const stock = await writes.updateProduct(next, movement);
    next.stock = stock ?? next.stock; // the database's count wins
    for (const key of Object.keys(product)) if (!(key in next)) delete product[key];
    Object.assign(product, next);
    if (movement) store.stockMovements.push(movement);
    res.json({ product });
  });

  // Product photos: four slots (0 is shown first). The body is the raw image, already shrunk by the browser.
  // 4 MB so an animated GIF from a real fish video fits; still photos are shrunk well under 1 MB by the browser.
  const photoSlot = (req) => {
    const slot = Number(req.params.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw new AppError(404, 'NOT_FOUND', 'Photo slots are 0 to 3.');
    return slot;
  };

  router.put('/admin/products/:id/photos/:slot', express.raw({ type: () => true, limit: '4mb' }), async (req, res) => {
    const product = findProduct(req.params.id);
    const slot = photoSlot(req);
    const contentType = Buffer.isBuffer(req.body) ? imageType(req.body) : null; // trust the bytes, not the header
    if (!contentType) throw new AppError(400, 'BAD_IMAGE', 'Upload a JPEG, PNG, WebP or GIF photo.');
    const at = await writes.savePhoto(product.id, slot, contentType, req.body);
    const list = (store.productPhotos.get(product.id) ?? []).filter((p) => p.slot !== slot);
    store.productPhotos.set(product.id, [...list, { slot, contentType, data: req.body, at }].sort((a, b) => a.slot - b.slot));
    res.json({ photos: photoSlots(store, product.id) });
  });

  router.delete('/admin/products/:id/photos/:slot', async (req, res) => {
    const product = findProduct(req.params.id);
    const slot = photoSlot(req);
    await writes.deletePhoto(product.id, slot);
    const list = (store.productPhotos.get(product.id) ?? []).filter((p) => p.slot !== slot);
    if (list.length) store.productPhotos.set(product.id, list);
    else store.productPhotos.delete(product.id); // "no entry" means no photos
    res.json({ photos: photoSlots(store, product.id) });
  });

  router.post('/admin/products/:id/stock', async (req, res) => {
    const product = findProduct(req.params.id);
    const { change, reason } = parse(stockBody, req.body);
    if (product.stock + change < 0) {
      throw new AppError(409, 'STOCK_NEGATIVE', `Only ${product.stock} in stock; you can remove at most ${product.stock}.`);
    }
    const movement = { id: `stk-${randomUUID()}`, productId: product.id, change, reason, by: req.user.id, at: new Date().toISOString() };
    // The database refuses a change that would go below zero there, whatever this copy says.
    const stock = await writes.adjustStock(product.id, change, movement);
    product.stock = stock ?? product.stock + change;
    store.stockMovements.push(movement);
    res.json({ product });
  });

  // Categories
  router.post('/admin/categories', async (req, res) => {
    const body = parse(categoryBody, req.body);
    if (store.categories.some((c) => c.name.toLowerCase() === body.name.toLowerCase())) {
      throw new AppError(409, 'CATEGORY_TAKEN', 'A category with that name exists.', { name: 'Already exists.' });
    }
    const category = { id: `cat-${randomUUID().slice(0, 8)}`, slug: uniqueSlug(store.categories, body.name), ...body };
    category.slug = (await writes.insertCategory(category, slugify(body.name))).slug ?? category.slug;
    store.categories.push(category);
    res.status(201).json({ category });
  });

  router.patch('/admin/categories/:id', async (req, res) => {
    const category = store.categories.find((c) => c.id === req.params.id);
    if (!category) throw new AppError(404, 'NOT_FOUND', 'No category with that id.');
    const body = parse(patchOf(categoryBody), req.body);
    if (body.name && store.categories.some((c) => c.id !== category.id && c.name.toLowerCase() === body.name.toLowerCase())) {
      throw new AppError(409, 'CATEGORY_TAKEN', 'A category with that name exists.', { name: 'Already exists.' });
    }
    await writes.updateCategory({ ...category, ...body });
    Object.assign(category, body); // the slug stays, so shop links keep working
    res.json({ category });
  });

  // Store details (shown in the footer, contact page and chat) and the FAQ
  router.get('/admin/store-info', (_req, res) => res.json({ info: publicStoreInfo(store) }));

  // QR codes buyers scan (QR Ph, BPI, MariBank…), slots 0–5. The body is the raw image, never shrunk, so it stays scannable.
  const qrKey = (req) => {
    const slot = Number(req.params.slot);
    if (!Number.isInteger(slot) || slot < 0 || slot >= QR_SLOTS) throw new AppError(404, 'NOT_FOUND', `QR slots are 0 to ${QR_SLOTS - 1}.`);
    return `qr${slot}`;
  };

  router.put('/admin/qr-codes/:slot', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
    const key = qrKey(req);
    const { label } = parse(qrLabelBody, { label: req.query.label });
    const type = Buffer.isBuffer(req.body) ? imageType(req.body) : null;
    const contentType = type === 'image/gif' ? null : type; // QR codes stay still images
    if (!contentType) throw new AppError(400, 'BAD_IMAGE', 'Upload the QR code as a JPEG, PNG or WebP image under 1 MB.');
    const at = await writes.saveStoreImage(key, label, contentType, req.body);
    store.storeImages.set(key, { label, contentType, data: req.body, at });
    res.json({ info: publicStoreInfo(store) });
  });

  router.patch('/admin/qr-codes/:slot', async (req, res) => {
    const key = qrKey(req);
    const image = store.storeImages.get(key);
    if (!image) throw new AppError(404, 'NOT_FOUND', 'There is no QR code there.');
    const { label } = parse(qrLabelBody, req.body);
    await writes.relabelStoreImage(key, label);
    image.label = label;
    res.json({ info: publicStoreInfo(store) });
  });

  router.delete('/admin/qr-codes/:slot', async (req, res) => {
    const key = qrKey(req);
    await writes.deleteStoreImage(key);
    store.storeImages.delete(key);
    res.json({ info: publicStoreInfo(store) });
  });

  router.put('/admin/store-info', async (req, res) => {
    const body = parse(storeInfoBody, req.body);
    const info = {
      ...body,
      social: body.social.map((s) => ({ platform: s.platform, label: SOCIAL_LABELS[s.platform], url: s.url })),
      placeholder: false, // real details from here on: the footer drops its placeholder note
    };
    await writes.saveStoreInfo(info);
    store.storeInfo = info;
    res.json({ info: publicStoreInfo(store) });
  });

  router.get('/admin/faqs', (_req, res) => res.json({ items: store.faqs }));

  router.post('/admin/faqs', async (req, res) => {
    const faq = { id: `faq-${randomUUID().slice(0, 8)}`, ...parse(faqBody, req.body), sample: false };
    await writes.insertFaq(faq);
    store.faqs.push(faq);
    res.status(201).json({ faq });
  });

  const findFaq = (id) => {
    const faq = store.faqs.find((f) => f.id === id);
    if (!faq) throw new AppError(404, 'NOT_FOUND', 'No FAQ with that id.');
    return faq;
  };

  router.patch('/admin/faqs/:id', async (req, res) => {
    const faq = findFaq(req.params.id);
    const changes = { ...parse(patchOf(faqBody), req.body), sample: false }; // an edited answer is the shop's own
    await writes.updateFaq({ ...faq, ...changes });
    Object.assign(faq, changes);
    res.json({ faq });
  });

  router.delete('/admin/faqs/:id', async (req, res) => {
    const faq = findFaq(req.params.id);
    await writes.deleteFaq(faq.id);
    store.faqs.splice(store.faqs.indexOf(faq), 1);
    res.status(204).end();
  });

  // Promo codes. No delete: past orders name their code, and switching one off does the same job.
  router.get('/admin/promo-codes', (_req, res) => res.json({ items: store.promoCodes }));

  router.post('/admin/promo-codes', async (req, res) => {
    const promo = checkPercent(parse(promoBody, req.body));
    if (store.promoCodes.some((c) => c.code === promo.code)) throw promoTaken();
    await writes.insertPromo(promo);
    store.promoCodes.push(promo);
    res.status(201).json({ promo });
  });

  router.patch('/admin/promo-codes/:code', async (req, res) => {
    const promo = store.promoCodes.find((c) => c.code === req.params.code);
    if (!promo) throw new AppError(404, 'NOT_FOUND', 'No promo code with that name.');
    const { code: _fixed, ...changes } = parse(patchOf(promoBody), req.body);
    const next = checkPercent({ ...promo, ...changes });
    await writes.updatePromo(next);
    Object.assign(promo, next);
    res.json({ promo });
  });

  // Shipping: couriers, their fees and tracking pages
  router.get('/admin/shipping-methods', (_req, res) => res.json({ items: store.shippingMethods }));

  router.patch('/admin/shipping-methods/:id', async (req, res) => {
    const method = store.shippingMethods.find((m) => m.id === req.params.id);
    if (!method) throw new AppError(404, 'NOT_FOUND', 'No courier with that id.');
    const changes = parse(shippingBody, req.body);
    const next = { ...method, ...changes };
    if (!next.active && !store.shippingMethods.some((m) => m.id !== method.id && m.active)) throw lastCourier();
    await writes.updateShippingMethod(next); // re-checks "one active" in the database
    Object.assign(method, changes);
    res.json({ method });
  });

  // Customers and payments
  router.get('/admin/customers', (req, res) => {
    const q = parse(listQuery, req.query);
    const term = q.search?.toLowerCase();
    const items = store.users
      .filter((u) => u.role === 'customer' && has(term, u.fullName, u.email, u.username))
      .map((u) => {
        const orders = store.orders.filter((o) => o.userId === u.id);
        return {
          id: u.id, fullName: u.fullName, username: u.username, email: u.email, createdAt: u.createdAt,
          lastSeenAt: u.lastSeenAt ?? null, online: isOnline(store, u.id),
          orderCount: orders.length,
          totalSpent: orders.filter((o) => o.paymentStatus === 'paid').reduce((s, o) => s + o.total, 0),
          lastOrderAt: orders.map((o) => o.createdAt).sort().at(-1) ?? null,
        };
      })
      // Online first, then whoever was here most recently.
      .sort((a, b) => (b.online - a.online) || (b.lastSeenAt ?? b.createdAt).localeCompare(a.lastSeenAt ?? a.createdAt));
    res.json(page(items, q));
  });

  router.get('/admin/payments', (req, res) => {
    const q = parse(listQuery, req.query);
    const items = store.payments
      .filter((p) => !q.status || p.status === q.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((p) => ({ ...publicPayment(store, p), customer: customerOf(store, p.userId) }))
      .filter((p) => has(q.search?.toLowerCase(), p.orderNumber, p.providerSessionId, p.customer?.email));
    res.json(page(items, q));
  });

  return router;
}

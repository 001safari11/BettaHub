import { open, seal } from '../crypto/sealed.js';
/**
 * Postgres is the source of truth for the catalog, orders and payments; the routes still
 * read the in-memory `store`, so it is filled from here at startup and kept in step by
 * src/db/writes.js. Every object comes back in exactly the shape the mock files use.
 */

// Map.groupBy needs Node 21; the README promises Node 20.
const groupBy = (rows, key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) ?? []), r]), new Map());
const num = (v) => (v == null ? v : Number(v));
const iso = (v) => (v == null ? null : new Date(v).toISOString());

export const toCategory = (r) => ({ id: r.id, slug: r.slug, name: r.name, kind: r.kind, description: r.description });

export function toProduct(r) {
  const p = {
    id: r.id, lot: r.lot, slug: r.slug, sku: r.sku, name: r.name, categoryId: r.category_id, type: r.type,
    price: num(r.price), stock: r.stock, status: r.status, featured: r.featured, bestSeller: r.best_seller,
    soldCount: r.sold_count, description: r.description, createdAt: iso(r.created_at),
  };
  if (r.fish_tail) {
    p.fish = { tail: r.fish_tail, color: r.fish_color, sex: r.fish_sex, ageMonths: r.fish_age_months, sizeCm: num(r.fish_size_cm) };
  }
  if (r.art) p.art = r.art;
  if (r.supply) p.supply = r.supply;
  return p;
}

export const toMovement = (r) => ({ id: r.id, productId: r.product_id, change: r.change, reason: r.reason, by: r.by_user, at: iso(r.at) });

const toHistory = (h) => ({
  status: h.status, at: iso(h.at),
  ...(h.by_user && { by: h.by_user }), ...(h.note && { note: h.note }), ...(h.reason && { reason: h.reason }),
});

/** Builds orders from their rows plus all item and history rows (any order; grouped here). */
export function toOrders(orderRows, itemRows, historyRows) {
  const items = groupBy(itemRows, 'order_id');
  const history = groupBy(historyRows, 'order_id');
  return orderRows.map((r) => {
    const o = {
      id: r.id, number: r.number, userId: r.user_id, status: r.status, paymentStatus: r.payment_status,
      paymentReference: open(r.payment_reference), shippingMethodId: r.shipping_method_id, trackingNumber: r.tracking_number,
      shippingAddress: {
        fullName: r.ship_full_name, phone: r.ship_phone, line1: r.ship_line1,
        city: r.ship_city, province: r.ship_province, postalCode: r.ship_postal_code,
      },
      items: (items.get(r.id) ?? []).sort((a, b) => a.line_no - b.line_no).map((i) => ({
        productId: i.product_id, name: i.name, sku: i.sku, unitPrice: num(i.unit_price), quantity: i.quantity,
        lineTotal: Math.round(num(i.unit_price) * i.quantity * 100) / 100, // whole centavos, no float noise
      })),
      subtotal: num(r.subtotal), discount: num(r.discount), promoCode: r.promo_code, shippingFee: num(r.shipping_fee),
      total: num(r.total), createdAt: iso(r.created_at),
    };
    if (r.client_request_id) o.clientRequestId = r.client_request_id;
    if (r.review_reminded_at) o.reviewRemindedAt = iso(r.review_reminded_at);
    // Sample orders have no history rows; leave the key out so they look exactly as before.
    const h = (history.get(r.id) ?? []).sort((a, b) => Number(a.id) - Number(b.id));
    if (h.length) o.statusHistory = h.map(toHistory);
    return o;
  });
}

export const toAddress = (r) => ({
  id: r.id, userId: r.user_id, label: r.label, fullName: r.full_name, phone: r.phone, line1: r.line1, city: r.city,
  province: r.province, postalCode: r.postal_code, isDefault: r.is_default, createdAt: iso(r.created_at),
});

export const toPayment = (r) => ({
  id: r.id, orderId: r.order_id, userId: r.user_id, provider: r.provider, providerSessionId: r.provider_session_id,
  amount: num(r.amount), currency: r.currency, status: r.status, checkoutUrl: r.checkout_url,
  expiresAt: iso(r.expires_at), paidAt: iso(r.paid_at), createdAt: iso(r.created_at), updatedAt: iso(r.updated_at),
});

/** Reads orders (all, or only those matching `where`) with their items and history. */
export async function selectOrders(q, where = 'TRUE', params = []) {
  const { rows } = await q.query(`SELECT * FROM orders WHERE ${where} ORDER BY created_at, id`, params);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [items, history] = await Promise.all([
    q.query('SELECT * FROM order_items WHERE order_id = ANY($1)', [ids]),
    q.query('SELECT * FROM order_status_history WHERE order_id = ANY($1)', [ids]),
  ]);
  return toOrders(rows, items.rows, history.rows);
}

// Column lists for inserts, shared with writes.js so seeding and live writes cannot drift.
export const productParams = (p) => [
  p.id, p.lot, p.slug, p.sku, p.name, p.categoryId, p.type, p.price, p.stock, p.status ?? 'active',
  Boolean(p.featured), Boolean(p.bestSeller), p.soldCount ?? 0, p.description ?? '',
  p.fish?.tail ?? null, p.fish?.color ?? null, p.fish?.sex ?? null, p.fish?.ageMonths ?? null, p.fish?.sizeCm ?? null,
  p.supply ? JSON.stringify(p.supply) : null, p.art ? JSON.stringify(p.art) : null, p.createdAt,
];
export const INSERT_PRODUCT = `INSERT INTO products (id, lot, slug, sku, name, category_id, type, price, stock, status,
  featured, best_seller, sold_count, description, fish_tail, fish_color, fish_sex, fish_age_months, fish_size_cm,
  supply, art, created_at)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`;

export async function insertOrderRows(q, o) {
  const a = o.shippingAddress;
  await q.query(
    `INSERT INTO orders (id, number, user_id, client_request_id, status, payment_status, payment_reference,
       shipping_method_id, tracking_number, ship_full_name, ship_phone, ship_line1, ship_city, ship_province,
       ship_postal_code, subtotal, discount, shipping_fee, total, promo_code, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
    [o.id, o.number, o.userId, o.clientRequestId ?? null, o.status, o.paymentStatus, seal(o.paymentReference ?? null),
      o.shippingMethodId, o.trackingNumber ?? null, a.fullName, a.phone, a.line1, a.city, a.province, a.postalCode,
      o.subtotal, o.discount ?? 0, o.shippingFee, o.total, o.promoCode ?? null, o.createdAt],
  );
  for (const [n, i] of o.items.entries()) {
    await q.query(
      'INSERT INTO order_items (order_id, line_no, product_id, name, sku, unit_price, quantity) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [o.id, n + 1, i.productId, i.name, i.sku, i.unitPrice, i.quantity],
    );
  }
  for (const h of o.statusHistory ?? []) await insertHistory(q, o.id, h);
}

export const insertHistory = (q, orderId, h) => q.query(
  'INSERT INTO order_status_history (order_id, status, at, by_user, note, reason) VALUES ($1,$2,$3,$4,$5,$6)',
  [orderId, h.status, h.at, h.by ?? null, h.note ?? null, h.reason ?? null],
);

export const paymentParams = (p) => [
  p.id, p.orderId, p.userId, p.provider, p.providerSessionId, p.amount, p.currency ?? 'PHP', p.status,
  p.checkoutUrl ?? null, p.expiresAt ?? null, p.paidAt ?? null, p.createdAt, p.updatedAt ?? p.createdAt,
];
export const INSERT_PAYMENT = `INSERT INTO payments (id, order_id, user_id, provider, provider_session_id, amount,
  currency, status, checkout_url, expires_at, paid_at, created_at, updated_at)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`;

/** Saves the mock collections, unless another server instance already did (checked under a lock). */
async function seed(db, store) {
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE categories, products IN EXCLUSIVE MODE');
    const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM products');
    if (n > 0) return;
    // Sample orders belong to the demo accounts; skip any whose account is not in this database.
    const { rows } = await tx.query('SELECT id FROM users');
    const users = new Set(rows.map((r) => r.id));
    const orders = store.orders.filter((o) => users.has(o.userId));
    const orderIds = new Set(orders.map((o) => o.id));
    for (const c of store.categories) {
      await tx.query('INSERT INTO categories (id, slug, name, kind, description) VALUES ($1,$2,$3,$4,$5)',
        [c.id, c.slug, c.name, c.kind, c.description ?? '']);
    }
    for (const p of store.products) await tx.query(INSERT_PRODUCT, productParams(p));
    for (const o of orders) await insertOrderRows(tx, o);
    for (const p of store.payments.filter((x) => orderIds.has(x.orderId))) await tx.query(INSERT_PAYMENT, paymentParams(p));
  });
}

const toEntry = (h) => ({ status: h.status, at: iso(h.at), ...(h.by_user && { by: h.by_user }), ...(h.note && { note: h.note }) });

export function toAppointments(rows, historyRows) {
  const history = groupBy(historyRows, 'appointment_id');
  return rows.map((r) => ({
    id: r.id, number: r.number, userId: r.user_id, ...(r.client_request_id && { clientRequestId: r.client_request_id }),
    type: r.type, startsAt: iso(r.starts_at), endsAt: iso(r.ends_at), status: r.status, orderId: r.order_id,
    notes: r.notes, adminNote: r.admin_note,
    history: (history.get(r.id) ?? []).sort((a, b) => Number(a.id) - Number(b.id)).map(toEntry),
    createdAt: iso(r.created_at),
  }));
}

export function toRefunds(rows, itemRows, historyRows) {
  const items = groupBy(itemRows, 'refund_id');
  const history = groupBy(historyRows, 'refund_id');
  return rows.map((r) => ({
    id: r.id, number: r.number, orderId: r.order_id, userId: r.user_id, reason: r.reason, details: r.details,
    items: (items.get(r.id) ?? []).sort((a, b) => a.line_no - b.line_no)
      .map((i) => ({ productId: i.product_id, name: i.name, quantity: i.quantity, unitPrice: num(i.unit_price) })),
    requestedAmount: num(r.requested_amount), approvedAmount: num(r.approved_amount), status: r.status,
    adminNote: r.admin_note, reference: r.reference,
    history: (history.get(r.id) ?? []).sort((a, b) => Number(a.id) - Number(b.id)).map(toEntry),
    createdAt: iso(r.created_at),
  }));
}

export const toShipping = (r) => ({
  id: r.id, provider: r.provider, name: r.name, fee: num(r.fee), etaText: r.eta_text, coverage: r.coverage,
  trackingUrlTemplate: r.tracking_url_template, active: r.active,
});

export const toFaq = (r) => ({ id: r.id, topic: r.topic, question: r.question, answer: r.answer, sample: r.sample });

export const insertFaq = (q, f) => q.query(
  'INSERT INTO faqs (id, topic, question, answer, sample) VALUES ($1, $2, $3, $4, $5)',
  [f.id, f.topic ?? '', f.question, f.answer, Boolean(f.sample)],
);

/**
 * The site always needs its details and FAQ, so the starter ones (marked as placeholders and
 * samples) are saved whenever they are missing, production included, until an admin edits them.
 */
async function seedStoreContent(db, store) {
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE store_settings, faqs IN EXCLUSIVE MODE');
    const { rows } = await tx.query('SELECT 1 FROM store_settings WHERE id = 1');
    if (rows.length) return;
    await tx.query('INSERT INTO store_settings (id, info) VALUES (1, $1)', [JSON.stringify(store.storeInfo)]);
    for (const f of store.faqs) await insertFaq(tx, f);
  });
}

export const toPromo = (r) => ({
  code: r.code, type: r.type, value: r.value, minSubtotal: r.min_subtotal, description: r.description, active: r.active,
  showOnHome: r.show_on_home,
});

export const insertPromo = (q, c) => q.query(
  'INSERT INTO promo_codes (code, type, value, min_subtotal, description, active, show_on_home) VALUES ($1, $2, $3, $4, $5, $6, $7)',
  [c.code, c.type, c.value, c.minSubtotal, c.description, c.active !== false, c.showOnHome === true],
);

/** The sample codes are demo data: saved only outside production, and only into an empty table. */
async function seedPromoCodes(db, store, seedDemo) {
  if (!seedDemo) return;
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE promo_codes IN EXCLUSIVE MODE');
    const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM promo_codes');
    if (n === 0) for (const c of store.promoCodes) await insertPromo(tx, c);
  });
}

/** Couriers must always exist (checkout needs them), so the defaults are saved whenever the table is empty. */
async function seedShipping(db, store) {
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE shipping_methods IN EXCLUSIVE MODE');
    const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM shipping_methods');
    if (n > 0) return;
    for (const s of store.shippingMethods) {
      await tx.query(
        'INSERT INTO shipping_methods (id, provider, name, fee, eta_text, coverage, tracking_url_template, active) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [s.id, s.provider, s.name, s.fee, s.etaText, s.coverage ?? '', s.trackingUrlTemplate ?? null, s.active !== false],
      );
    }
  });
}

export const toReview = (r) => ({
  id: r.id, productId: r.product_id, userId: r.user_id, authorName: r.author_name, rating: r.rating, body: r.body,
  status: r.status, sample: r.sample, moderationNote: r.moderation_note, createdAt: iso(r.created_at),
});

export const toRating = (r) => ({
  id: r.id, kind: r.kind, userId: r.user_id, orderId: r.order_id, authorName: r.author_name, rating: r.rating, body: r.body,
  status: r.status, createdAt: iso(r.created_at),
});

export const insertRating = (q, r) => q.query(
  'INSERT INTO ratings (id, kind, user_id, order_id, author_name, rating, body, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)',
  [r.id, r.kind, r.userId ?? null, r.orderId ?? null, r.authorName ?? '', r.rating, r.body ?? '', r.status, r.createdAt],
);

export const toMessage = (r) => ({
  id: r.id, name: r.name, email: r.email, subject: r.subject, message: r.message, status: r.status,
  createdAt: iso(r.created_at), ...(r.handled_at && { handledAt: iso(r.handled_at), handledBy: r.handled_by }),
});

export const insertEntry = (q, table, key, id, h) => q.query(
  `INSERT INTO ${table} (${key}, status, at, by_user, note) VALUES ($1, $2, $3, $4, $5)`,
  [id, h.status, h.at, h.by ?? null, h.note ?? null],
);

export async function insertAppointmentRows(q, a) {
  await q.query(
    `INSERT INTO appointments (id, number, user_id, client_request_id, type, starts_at, ends_at, status, order_id, notes, admin_note, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [a.id, a.number, a.userId, a.clientRequestId ?? null, a.type, a.startsAt, a.endsAt, a.status, a.orderId ?? null,
      a.notes ?? null, a.adminNote ?? null, a.createdAt],
  );
  for (const h of a.history ?? []) await insertEntry(q, 'appointment_history', 'appointment_id', a.id, h);
}

export async function insertRefundRows(q, r) {
  await q.query(
    `INSERT INTO refund_requests (id, number, order_id, user_id, reason, details, requested_amount, approved_amount, status, admin_note, reference, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [r.id, r.number, r.orderId, r.userId, r.reason, r.details, r.requestedAmount, r.approvedAmount ?? null, r.status,
      r.adminNote ?? null, r.reference ?? null, r.createdAt],
  );
  for (const [n, i] of r.items.entries()) {
    await q.query('INSERT INTO refund_request_items (refund_id, line_no, product_id, name, quantity, unit_price) VALUES ($1, $2, $3, $4, $5, $6)',
      [r.id, n + 1, i.productId, i.name, i.quantity, i.unitPrice]);
  }
  for (const h of r.history ?? []) await insertEntry(q, 'refund_history', 'refund_id', r.id, h);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const insertReview = (q, r) => q.query(
  `INSERT INTO reviews (id, product_id, user_id, author_name, rating, body, status, sample, moderation_note, created_at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
  [r.id, r.productId, UUID.test(r.userId ?? '') ? r.userId : null, r.authorName, r.rating, r.body, r.status,
    Boolean(r.sample), r.moderationNote ?? null, r.createdAt],
);

export const insertMessage = (q, m) => q.query(
  'INSERT INTO contact_messages (id, name, email, subject, message, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
  [m.id, m.name, m.email, m.subject ?? '', m.message, m.status ?? 'new', m.createdAt],
);

/**
 * The booking rules must always exist, so the defaults from the mock file are saved whenever the
 * row is missing (production included: they are the shop's starting configuration). Sample
 * appointments, refunds, reviews and messages are added at that same moment, outside production only.
 */
async function seedBookingsAndFeedback(db, store, seedDemo) {
  await db.transaction(async (tx) => {
    await tx.query('LOCK TABLE appointment_settings IN EXCLUSIVE MODE');
    const { rows } = await tx.query('SELECT 1 FROM appointment_settings WHERE id = 1');
    if (rows.length) return;
    await tx.query('INSERT INTO appointment_settings (id, settings) VALUES (1, $1)', [JSON.stringify(store.appointmentSettings)]);
    if (!seedDemo) return;
    const users = new Set((await tx.query('SELECT id FROM users')).rows.map((r) => r.id));
    const products = new Set((await tx.query('SELECT id FROM products')).rows.map((r) => r.id));
    const orders = new Set((await tx.query('SELECT id FROM orders')).rows.map((r) => r.id));
    for (const a of store.appointments) {
      if (users.has(a.userId) && (!a.orderId || orders.has(a.orderId))) await insertAppointmentRows(tx, a);
    }
    for (const r of store.refundRequests) if (users.has(r.userId) && orders.has(r.orderId)) await insertRefundRows(tx, r);
    for (const r of store.reviews) {
      // A sample review whose author is not an account here is kept without one.
      if (products.has(r.productId)) await insertReview(tx, { ...r, userId: users.has(r.userId) ? r.userId : null });
    }
    for (const m of store.contactMessages) await insertMessage(tx, m);
  });
}

/**
 * Fills store.categories, products, stockMovements, orders and payments from Postgres.
 * With seedDemo and an empty catalog, the mock collections already in `store` are saved first.
 * Call after loadUsers: orders and payments reference users.
 */
export async function loadStore(db, store, { seedDemo = false } = {}) {
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM products');
  if (n === 0 && seedDemo) await seed(db, store);
  await seedBookingsAndFeedback(db, store, seedDemo);
  await seedShipping(db, store);
  await seedStoreContent(db, store);
  await seedPromoCodes(db, store, seedDemo);

  const [categories, products, movements, payments, addresses, settings, appointments, appointmentHistory,
    refunds, refundItems, refundHistory, reviews, messages, ratings, shipping, storeInfo, faqs, promos] = await Promise.all([
    db.query('SELECT * FROM categories ORDER BY position'),
    db.query('SELECT * FROM products ORDER BY lot'),
    db.query('SELECT * FROM stock_movements ORDER BY at, id'),
    db.query('SELECT * FROM payments ORDER BY created_at, id'),
    db.query('SELECT * FROM addresses ORDER BY created_at, id'),
    db.query('SELECT settings FROM appointment_settings WHERE id = 1'),
    db.query('SELECT * FROM appointments ORDER BY created_at, id'),
    db.query('SELECT * FROM appointment_history ORDER BY id'),
    db.query('SELECT * FROM refund_requests ORDER BY created_at, id'),
    db.query('SELECT * FROM refund_request_items ORDER BY refund_id, line_no'),
    db.query('SELECT * FROM refund_history ORDER BY id'),
    db.query('SELECT * FROM reviews ORDER BY created_at, id'),
    db.query('SELECT * FROM contact_messages ORDER BY created_at, id'),
    db.query('SELECT * FROM ratings ORDER BY created_at, id'),
    db.query('SELECT * FROM shipping_methods ORDER BY position'),
    db.query('SELECT info FROM store_settings WHERE id = 1'),
    db.query('SELECT * FROM faqs ORDER BY position'),
    db.query('SELECT * FROM promo_codes ORDER BY position'),
  ]);
  // shortcut: every photo is held in memory (~150 KB each, up to 4 per product); move them to object storage past a few hundred products.
  const photos = await db.query('SELECT * FROM product_photos ORDER BY product_id, slot');
  store.productPhotos = new Map();
  for (const r of photos.rows) {
    const list = store.productPhotos.get(r.product_id) ?? [];
    list.push({ slot: r.slot, contentType: r.content_type, data: Buffer.from(r.data), at: iso(r.updated_at) });
    store.productPhotos.set(r.product_id, list);
  }
  const images = await db.query('SELECT * FROM store_images');
  store.storeImages = new Map(images.rows.map((r) => [r.key, { label: r.label, contentType: r.content_type, data: Buffer.from(r.data), at: iso(r.updated_at) }]));
  store.promoCodes = promos.rows.map(toPromo);
  store.shippingMethods = shipping.rows.map(toShipping);
  store.storeInfo = storeInfo.rows[0].info;
  store.faqs = faqs.rows.map(toFaq);
  store.appointmentSettings = settings.rows[0].settings;
  store.appointments = toAppointments(appointments.rows, appointmentHistory.rows);
  store.refundRequests = toRefunds(refunds.rows, refundItems.rows, refundHistory.rows);
  store.reviews = reviews.rows.map(toReview);
  store.contactMessages = messages.rows.map(toMessage);
  const visits = await db.query("SELECT * FROM site_visits WHERE day >= CURRENT_DATE - 90");
  store.visits = new Map(visits.rows.map((r) => {
    const day = r.day instanceof Date ? r.day.toISOString().slice(0, 10) : String(r.day).slice(0, 10);
    return [`${day}|${r.visitor_id}`, { day, visitorId: r.visitor_id, userId: r.user_id, views: r.views, lastPath: r.last_path, lastAt: iso(r.last_at) }];
  }));
  store.fishAlerts = (await db.query('SELECT email FROM new_fish_alerts ORDER BY created_at')).rows.map((r) => r.email);
  const chats = await db.query('SELECT * FROM chat_messages ORDER BY created_at, id');
  store.chats = chats.rows.map((r) => ({
    id: r.id, userId: r.user_id, sender: r.sender, text: open(r.body) ?? '', fileId: r.file_id, fileType: r.file_type,
    readAt: iso(r.read_at), createdAt: iso(r.created_at),
  }));
  store.ratings = ratings.rows.map(toRating);
  store.categories = categories.rows.map(toCategory);
  store.products = products.rows.map(toProduct);
  store.stockMovements = movements.rows.map(toMovement);
  store.orders = await selectOrders(db);
  store.payments = payments.rows.map(toPayment);
  store.addresses = addresses.rows.map(toAddress);
}

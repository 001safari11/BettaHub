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
      paymentReference: r.payment_reference, shippingMethodId: r.shipping_method_id, trackingNumber: r.tracking_number,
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
    [o.id, o.number, o.userId, o.clientRequestId ?? null, o.status, o.paymentStatus, o.paymentReference ?? null,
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

/**
 * Fills store.categories, products, stockMovements, orders and payments from Postgres.
 * With seedDemo and an empty catalog, the mock collections already in `store` are saved first.
 * Call after loadUsers: orders and payments reference users.
 */
export async function loadStore(db, store, { seedDemo = false } = {}) {
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM products');
  if (n === 0 && seedDemo) await seed(db, store);

  const [categories, products, movements, payments, addresses] = await Promise.all([
    db.query('SELECT * FROM categories ORDER BY position'),
    db.query('SELECT * FROM products ORDER BY lot'),
    db.query('SELECT * FROM stock_movements ORDER BY at, id'),
    db.query('SELECT * FROM payments ORDER BY created_at, id'),
    db.query('SELECT * FROM addresses ORDER BY created_at, id'),
  ]);
  store.categories = categories.rows.map(toCategory);
  store.products = products.rows.map(toProduct);
  store.stockMovements = movements.rows.map(toMovement);
  store.orders = await selectOrders(db);
  store.payments = payments.rows.map(toPayment);
  store.addresses = addresses.rows.map(toAddress);
}

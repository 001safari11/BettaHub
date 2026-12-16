import { openBytes, seal, sealBytes } from '../crypto/sealed.js';
import { AppError } from '../errors.js';
import { updateProfile } from './users.js';
import {
  INSERT_PAYMENT, INSERT_PRODUCT, insertAppointmentRows, insertEntry, insertHistory, insertMessage, insertOrderRows, insertRating,
  insertFaq, insertPromo, insertRefundRows, insertReview, paymentParams, productParams, selectOrders, toAppointments,
} from './mirror.js';

/**
 * Every write to the catalog, orders and payments. Routes call these BEFORE changing the
 * in-memory store, so a write the database refuses leaves memory untouched.
 * Without a database (tests on mock data) the same calls succeed without SQL.
 */
export function createWrites(db) {
  if (!db) return nullWrites;
  const bind = (q) => ({
    /**
     * Takes the stock and saves the order in one transaction. Returns { number, stock }
     * (the order number the database assigned, and each product's new stock) or { existing } when this user already placed
     * an order with the same clientRequestId (a double submit, possibly to another server).
     */
    async placeOrder(order) {
      return inTransaction(q, async (tx) => {
        // One checkout at a time per database: makes the duplicate check and the next order number exact.
        await tx.query('LOCK TABLE orders IN SHARE ROW EXCLUSIVE MODE');
        const [existing] = await selectOrders(tx, 'user_id = $1 AND client_request_id = $2', [order.userId, order.clientRequestId]);
        if (existing) {
          // Also hand back the current stock of its products: the server answering may not have seen that sale.
          const { rows } = await tx.query('SELECT id, stock FROM products WHERE id = ANY($1)', [existing.items.map((i) => i.productId)]);
          return { existing, stock: Object.fromEntries(rows.map((r) => [r.id, r.stock])) };
        }
        const stock = {};
        for (const item of order.items) {
          const { rows } = await tx.query(
            `UPDATE products SET stock = stock - $2 WHERE id = $1 AND status = 'active' AND stock >= $2 RETURNING stock`,
            [item.productId, item.quantity],
          );
          if (!rows.length) throw new AppError(409, 'STOCK_CHANGED', 'Some items in your cart changed. Please review your cart.');
          stock[item.productId] = rows[0].stock;
        }
        const { rows: [{ max }] } = await tx.query(
          `SELECT coalesce(max(substring(number FROM '[0-9]+')::int), 1000) AS max FROM orders`,
        );
        const number = `BH-${max + 1}`;
        await insertOrderRows(tx, { ...order, number });
        return { number, stock };
      });
    },

    /**
     * Cancels an order: its items go back on sale, its open checkouts expire, and the
     * history entry is saved. `order` is the order as the caller saw it: if the database has
     * moved on (already cancelled, or paid through another server) nothing changes and this
     * throws 409 ORDER_CHANGED, so stock is never put back twice. Returns { stock }.
     */
    async cancelOrder(order, entry, { paymentStatus, trackingNumber = order.trackingNumber }) {
      return inTransaction(q, async (tx) => {
        // Same lock, taken first, as placeOrder: the two can never wait on each other.
        await tx.query('LOCK TABLE orders IN SHARE ROW EXCLUSIVE MODE');
        const { rows: changed } = await tx.query(
          `UPDATE orders SET status = 'cancelled', payment_status = $4, tracking_number = $5
           WHERE id = $1 AND status = $2 AND payment_status = $3 RETURNING id`,
          [order.id, order.status, order.paymentStatus, paymentStatus, trackingNumber ?? null],
        );
        if (!changed.length) throw orderChanged();
        const stock = {};
        // Fixed order (by product id) so concurrent cancels lock product rows the same way.
        for (const item of [...order.items].sort((a, b) => a.productId.localeCompare(b.productId))) {
          const { rows } = await tx.query('UPDATE products SET stock = stock + $2 WHERE id = $1 RETURNING stock', [item.productId, item.quantity]);
          if (rows.length) stock[item.productId] = rows[0].stock;
        }
        await tx.query(`UPDATE payments SET status = 'expired', updated_at = $2 WHERE order_id = $1 AND status = 'pending'`, [order.id, entry.at]);
        await insertHistory(tx, order.id, entry);
        return { stock };
      });
    },

    /**
     * Saves an order's status, payment status, payment reference and tracking number, plus an
     * optional history entry, but only if the database still has the status and payment status
     * in `prev` (the order as the caller saw it). Returns false when it had moved on.
     */
    async updateOrder(next, entry, prev) {
      return inTransaction(q, async (tx) => {
        const { rows } = await tx.query(
          `UPDATE orders SET status = $2, payment_status = $3, payment_reference = $4, tracking_number = $5
           WHERE id = $1 AND status = $6 AND payment_status = $7 RETURNING id`,
          [next.id, next.status, next.paymentStatus, seal(next.paymentReference ?? null), next.trackingNumber ?? null,
            prev.status, prev.paymentStatus],
        );
        if (!rows.length) return false;
        if (entry) await insertHistory(tx, next.id, entry);
        return true;
      });
    },

    insertPayment: (p) => q.query(INSERT_PAYMENT, paymentParams(p)),

    /** Marks the order's review reminder as sent. False when it already was (another server got there first). */
    markReviewReminded: async (order, at) => (await q.query(
      'UPDATE orders SET review_reminded_at = $2 WHERE id = $1 AND review_reminded_at IS NULL RETURNING id', [order.id, at],
    )).rows.length > 0,

    /** Saves a payment's status, paid time and update time. */
    updatePayment: (p) => q.query(
      'UPDATE payments SET status = $2, paid_at = $3, updated_at = $4 WHERE id = $1',
      [p.id, p.status, p.paidAt ?? null, p.updatedAt],
    ),

    /**
     * Saves a new product and its first stock movement. The database picks the lot number and
     * a free slug (two servers may create products at once). Returns { lot, slug }.
     */
    async insertProduct(product, movement, baseSlug) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE products IN SHARE ROW EXCLUSIVE MODE');
        const { rows: [{ lot }] } = await tx.query('SELECT coalesce(max(lot), 0) + 1 AS lot FROM products');
        const slug = await freeSlug(tx, 'products', baseSlug);
        await catalogUnique(() => tx.query(INSERT_PRODUCT, productParams({ ...product, lot, slug })));
        if (movement) await insertMovement(tx, movement);
        return { lot, slug };
      });
    },

    /**
     * Saves a product's editable fields. Stock is never overwritten with this server's copy
     * (it may be stale): an edited stock is applied as the movement's change, with the same
     * floor as adjustStock. Returns the product's stock in the database.
     */
    async updateProduct(next, movement) {
      return inTransaction(q, async (tx) => {
        const [, , , sku, name, categoryId, type, price, , status, featured, bestSeller, , description,
          tail, color, sex, age, size, supply, art] = productParams(next);
        const { rows: [saved] } = await catalogUnique(() => tx.query(
          `UPDATE products SET sku = $2, name = $3, category_id = $4, type = $5, price = $6, status = $7,
             featured = $8, best_seller = $9, description = $10, fish_tail = $11, fish_color = $12, fish_sex = $13,
             fish_age_months = $14, fish_size_cm = $15, supply = $16, art = $17
           WHERE id = $1 RETURNING stock`,
          [next.id, sku, name, categoryId, type, price, status, featured, bestSeller, description,
            tail, color, sex, age, size, supply, art],
        ));
        if (!movement) return saved.stock;
        return addStock(tx, next.id, movement.change, movement);
      });
    },

    /** Adds `change` to the stock unless that would go below zero. Returns the new stock. */
    adjustStock: (productId, change, movement) => inTransaction(q, (tx) => addStock(tx, productId, change, movement)),

    /** Saves a new category with a free slug. Returns { slug }. */
    async insertCategory(category, baseSlug) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE categories IN SHARE ROW EXCLUSIVE MODE');
        const slug = await freeSlug(tx, 'categories', baseSlug);
        await catalogUnique(() => tx.query(
          'INSERT INTO categories (id, slug, name, kind, description) VALUES ($1, $2, $3, $4, $5)',
          [category.id, slug, category.name, category.kind, category.description ?? ''],
        ));
        return { slug };
      });
    },

    /** Saves a category's name, kind and description (the slug never changes, so links keep working). */
    updateCategory: (c) => catalogUnique(() => q.query(
      'UPDATE categories SET name = $2, kind = $3, description = $4 WHERE id = $1', [c.id, c.name, c.kind, c.description ?? ''],
    )),

    /**
     * Saves a new address unless the customer already has MAX_ADDRESSES (409 ADDRESS_LIMIT).
     * Their first address becomes the default. Returns { isDefault }.
     */
    async insertAddress(a) {
      return inTransaction(q, async (tx) => {
        await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [a.userId]); // one address change per customer at a time
        const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM addresses WHERE user_id = $1', [a.userId]);
        if (n >= MAX_ADDRESSES) throw addressLimit();
        const isDefault = n === 0;
        await tx.query(
          `INSERT INTO addresses (id, user_id, label, full_name, phone, line1, city, province, postal_code, is_default, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [a.id, a.userId, a.label, a.fullName, a.phone, a.line1, a.city, a.province, a.postalCode, isDefault, a.createdAt],
        );
        return { isDefault };
      });
    },

    /** Saves an address's fields; with makeDefault it becomes the customer's only default. */
    async updateAddress(a, makeDefault) {
      return inTransaction(q, async (tx) => {
        await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [a.userId]);
        if (makeDefault) await tx.query('UPDATE addresses SET is_default = false WHERE user_id = $1 AND id <> $2 AND is_default', [a.userId, a.id]);
        await tx.query(
          `UPDATE addresses SET label = $2, full_name = $3, phone = $4, line1 = $5, city = $6, province = $7, postal_code = $8,
             is_default = is_default OR $9 WHERE id = $1`,
          [a.id, a.label, a.fullName, a.phone, a.line1, a.city, a.province, a.postalCode, Boolean(makeDefault)],
        );
      });
    },

    /** Deletes an address; if it was the default, the oldest remaining one takes over. Returns { promotedId }. */
    async deleteAddress(a) {
      return inTransaction(q, async (tx) => {
        await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [a.userId]);
        const { rows: [gone] } = await tx.query('DELETE FROM addresses WHERE id = $1 RETURNING is_default', [a.id]);
        if (!gone?.is_default) return { promotedId: null };
        const { rows: [next] } = await tx.query(
          `UPDATE addresses SET is_default = true WHERE id = (
             SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at, id LIMIT 1) RETURNING id`,
          [a.userId],
        );
        return { promotedId: next?.id ?? null };
      });
    },

    updateProfile: (user) => updateProfile(q, user),

    /**
     * Books a slot in one transaction: re-counts the slot's active bookings against `capacity`
     * and the customer's own overlapping bookings, then numbers and saves it. Returns { number }
     * or { existing } for a request this customer already made (a double submit to any server).
     */
    async placeAppointment(a, capacity) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE appointments IN SHARE ROW EXCLUSIVE MODE');
        const { rows: dup } = await tx.query('SELECT * FROM appointments WHERE user_id = $1 AND client_request_id = $2', [a.userId, a.clientRequestId]);
        if (dup.length) return { existing: await appointmentWithHistory(tx, dup[0]) };
        await checkSlot(tx, a, capacity);
        const { rows: [{ max }] } = await tx.query(`SELECT coalesce(max(substring(number FROM '[0-9]+')::int), 1000) AS max FROM appointments`);
        const number = `AP-${max + 1}`;
        await insertAppointmentRows(tx, { ...a, number });
        return { number };
      });
    },

    /**
     * Saves an appointment's status, time and admin note plus a history entry, only if the database
     * still has the status and time in `prev`. A new time is re-checked like a booking. Returns false
     * when the appointment had moved on.
     */
    async updateAppointment(next, entry, prev, capacity) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE appointments IN SHARE ROW EXCLUSIVE MODE');
        if (next.startsAt !== prev.startsAt) await checkSlot(tx, next, capacity);
        const { rows } = await tx.query(
          `UPDATE appointments SET status = $2, starts_at = $3, ends_at = $4, admin_note = $5
           WHERE id = $1 AND status = $6 AND starts_at = $7 RETURNING id`,
          [next.id, next.status, next.startsAt, next.endsAt, next.adminNote ?? null, prev.status, prev.startsAt],
        );
        if (!rows.length) return false;
        await insertEntry(tx, 'appointment_history', 'appointment_id', next.id, entry);
        return true;
      });
    },

    saveAppointmentSettings: (settings) => q.query(
      'UPDATE appointment_settings SET settings = $1, updated_at = now() WHERE id = 1', [JSON.stringify(settings)],
    ),

    /** Saves a refund request unless its order already has an open one (409 REFUND_OPEN). Returns { number }. */
    async placeRefund(r) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE refund_requests IN SHARE ROW EXCLUSIVE MODE');
        const { rows: open } = await tx.query(`SELECT 1 FROM refund_requests WHERE order_id = $1 AND status IN ('pending', 'approved')`, [r.orderId]);
        if (open.length) throw refundOpen();
        const { rows: [{ max }] } = await tx.query(`SELECT coalesce(max(substring(number FROM '[0-9]+')::int), 1000) AS max FROM refund_requests`);
        const number = `RF-${max + 1}`;
        await insertRefundRows(tx, { ...r, number });
        return { number };
      });
    },

    /** Saves a refund decision plus its history entry, only if the database still has `prev.status`. Returns false otherwise. */
    async updateRefund(next, entry, prev) {
      return inTransaction(q, async (tx) => {
        const { rows } = await tx.query(
          `UPDATE refund_requests SET status = $2, approved_amount = $3, admin_note = $4, reference = $5
           WHERE id = $1 AND status = $6 RETURNING id`,
          [next.id, next.status, next.approvedAmount ?? null, next.adminNote ?? null, next.reference ?? null, prev.status],
        );
        if (!rows.length) return false;
        await insertEntry(tx, 'refund_history', 'refund_id', next.id, entry);
        return true;
      });
    },

    /** Saves a new review; a second review of the same product by the same customer is a 409. */
    async insertReview(r) {
      try {
        await insertReview(q, r);
      } catch (err) {
        if (err.code === '23505') throw alreadyReviewed();
        throw err;
      }
    },

    updateReview: (r) => q.query('UPDATE reviews SET status = $2, moderation_note = $3 WHERE id = $1', [r.id, r.status, r.moderationNote ?? null]),

    insertMessage: (m) => insertMessage(q, m),
    /** Saves a star rating; a second shop rating for the same order is a 409. */
    async insertRating(r) {
      try {
        await insertRating(q, r);
      } catch (err) {
        if (err.code === '23505') throw alreadyRated();
        throw err;
      }
    },
    updateRating: (r) => q.query('UPDATE ratings SET status = $2 WHERE id = $1', [r.id, r.status]),

    saveStoreInfo: (info) => q.query('UPDATE store_settings SET info = $1, updated_at = now() WHERE id = 1', [JSON.stringify(info)]),
    insertFaq: (f) => insertFaq(q, f),
    updateFaq: (f) => q.query('UPDATE faqs SET topic = $2, question = $3, answer = $4, sample = $5 WHERE id = $1',
      [f.id, f.topic ?? '', f.question, f.answer, Boolean(f.sample)]),
    deleteFaq: (id) => q.query('DELETE FROM faqs WHERE id = $1', [id]),

    /** Saves or replaces the photo in one of a product's slots (0–3); returns when it was saved. */
    async savePhoto(productId, slot, contentType, data) {
      const { rows: [row] } = await q.query(
        `INSERT INTO product_photos (product_id, slot, content_type, data) VALUES ($1, $2, $3, $4)
         ON CONFLICT (product_id, slot) DO UPDATE SET content_type = $3, data = $4, updated_at = now() RETURNING updated_at`,
        [productId, slot, contentType, data],
      );
      return new Date(row.updated_at).toISOString();
    },
    deletePhoto: (productId, slot) => q.query('DELETE FROM product_photos WHERE product_id = $1 AND slot = $2', [productId, slot]),

    /** Saves or replaces a QR code slot (qr0–qr5) with its label; returns when it was saved. */
    async saveStoreImage(key, label, contentType, data) {
      const { rows: [row] } = await q.query(
        `INSERT INTO store_images (key, label, content_type, data) VALUES ($1, $2, $3, $4)
         ON CONFLICT (key) DO UPDATE SET label = $2, content_type = $3, data = $4, updated_at = now() RETURNING updated_at`,
        [key, label, contentType, data],
      );
      return new Date(row.updated_at).toISOString();
    },
    relabelStoreImage: (key, label) => q.query('UPDATE store_images SET label = $2 WHERE key = $1', [key, label]),
    deleteStoreImage: (key) => q.query('DELETE FROM store_images WHERE key = $1', [key]),

    async insertPromo(c) {
      try {
        await insertPromo(q, c);
      } catch (err) {
        if (err.code === '23505') throw promoTaken(); // another admin just added the same code
        throw err;
      }
    },
    updatePromo: (c) => q.query(
      'UPDATE promo_codes SET type = $2, value = $3, min_subtotal = $4, description = $5, active = $6, show_on_home = $7, updated_at = now() WHERE code = $1',
      [c.code, c.type, c.value, c.minSubtotal, c.description, c.active, c.showOnHome === true],
    ),

    /** Saves a courier's details; refuses (409 LAST_COURIER) to leave no courier active. */
    async updateShippingMethod(s) {
      return inTransaction(q, async (tx) => {
        await tx.query('LOCK TABLE shipping_methods IN SHARE ROW EXCLUSIVE MODE');
        await tx.query(
          `UPDATE shipping_methods SET name = $2, fee = $3, eta_text = $4, coverage = $5, tracking_url_template = $6,
             active = $7, updated_at = now() WHERE id = $1`,
          [s.id, s.name, s.fee, s.etaText, s.coverage ?? '', s.trackingUrlTemplate ?? null, s.active],
        );
        const { rows: [{ n }] } = await tx.query('SELECT count(*)::int AS n FROM shipping_methods WHERE active');
        if (n === 0) throw lastCourier();
      });
    },

    updateMessage: (m) => q.query(
      'UPDATE contact_messages SET status = $2, handled_at = $3, handled_by = $4 WHERE id = $1',
      [m.id, m.status, m.handledAt ?? null, m.handledBy ?? null],
    ),

    touchUser: (id, at) => q.query('UPDATE users SET last_seen_at = $2 WHERE id = $1', [id, at]),
    recordVisit: (v) => q.query(
      `INSERT INTO site_visits (day, visitor_id, user_id, views, last_path, last_at) VALUES ($1, $2, $3, 1, $4, $5)
       ON CONFLICT (day, visitor_id) DO UPDATE SET views = site_visits.views + 1, last_path = $4, last_at = $5,
         user_id = COALESCE($3, site_visits.user_id)`,
      [v.day, v.visitorId, v.userId, v.lastPath, v.lastAt],
    ),
    dropVisits: (before) => q.query('DELETE FROM site_visits WHERE day < $1', [before]),
    addFishAlert: (email) => q.query('INSERT INTO new_fish_alerts (email) VALUES ($1) ON CONFLICT DO NOTHING', [email]),
    dropFishAlerts: (emails) => q.query('DELETE FROM new_fish_alerts WHERE email = ANY($1)', [emails]),
    insertChat: (m) => q.query(
      'INSERT INTO chat_messages (id, user_id, sender, body, file_id, file_type, read_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [m.id, m.userId, m.sender, seal(m.text || null), m.fileId ?? null, m.fileType ?? null, m.readAt ?? null, m.createdAt],
    ),
    markChatRead: (userId, sender, at) => q.query(
      'UPDATE chat_messages SET read_at = $3 WHERE user_id = $1 AND sender = $2 AND read_at IS NULL', [userId, sender, at]),
    saveChatFile: (id, contentType, data) => q.query(
      'INSERT INTO chat_files (id, content_type, data) VALUES ($1, $2, $3)', [id, contentType, sealBytes(data)]),
    async chatFile(id) {
      const { rows: [r] } = await q.query('SELECT content_type, data FROM chat_files WHERE id = $1', [id]);
      return r ? { contentType: r.content_type, data: openBytes(Buffer.from(r.data)) } : null;
    },
    /** Deletes files sent before `before`; returns their ids. */
    async dropChatFiles(before) {
      const { rows } = await q.query('DELETE FROM chat_files WHERE created_at < $1 RETURNING id', [before]);
      return rows.map((r) => r.id);
    },

    transaction: (fn) => inTransaction(q, (tx) => fn(bind(tx))),
  });
  return bind(db);
}

/** Adds `change` to a product's stock and logs the movement, unless stock would go below zero (409). */
async function addStock(tx, productId, change, movement) {
  const { rows } = await tx.query(
    'UPDATE products SET stock = stock + $2 WHERE id = $1 AND stock + $2 >= 0 RETURNING stock', [productId, change],
  );
  if (!rows.length) {
    const { rows: [p] } = await tx.query('SELECT stock FROM products WHERE id = $1', [productId]);
    throw new AppError(409, 'STOCK_NEGATIVE', `Only ${p?.stock ?? 0} in stock; you can remove at most ${p?.stock ?? 0}.`);
  }
  await insertMovement(tx, movement);
  return rows[0].stock;
}

export const MAX_ADDRESSES = 5;
export const addressLimit = () => new AppError(409, 'ADDRESS_LIMIT', `You can save up to ${MAX_ADDRESSES} addresses. Delete one first.`);

const ACTIVE_APPOINTMENT = `status IN ('pending', 'approved')`;

/** Under the appointments lock: the slot still has room, and the customer has nothing else at that time. */
async function checkSlot(tx, a, capacity) {
  const { rows: [{ n }] } = await tx.query(
    `SELECT count(*)::int AS n FROM appointments WHERE type = $1 AND starts_at = $2 AND ${ACTIVE_APPOINTMENT} AND id <> $3`,
    [a.type, a.startsAt, a.id],
  );
  if (n >= capacity) throw new AppError(409, 'SLOT_FULL', 'Someone just booked that slot. Pick another time.');
  const { rows: clash } = await tx.query(
    `SELECT 1 FROM appointments WHERE user_id = $1 AND id <> $2 AND ${ACTIVE_APPOINTMENT} AND starts_at < $4 AND ends_at > $3`,
    [a.userId, a.id, a.startsAt, a.endsAt],
  );
  if (clash.length) throw new AppError(409, 'ALREADY_BOOKED', 'You already have an appointment at that time.');
}

async function appointmentWithHistory(tx, row) {
  const { rows } = await tx.query('SELECT * FROM appointment_history WHERE appointment_id = $1', [row.id]);
  return toAppointments([row], rows)[0];
}

export const appointmentChanged = () => new AppError(409, 'APPOINTMENT_CHANGED', 'This appointment was just changed. Reload the page and try again.');
export const refundChanged = () => new AppError(409, 'REFUND_CHANGED', 'This refund request was just changed. Reload the page and try again.');
const refundOpen = () => new AppError(409, 'REFUND_OPEN', 'This order already has a refund request in progress.');
const alreadyReviewed = () => new AppError(409, 'ALREADY_REVIEWED', "You've already reviewed this product.");
export const alreadyRated = () => new AppError(409, 'ALREADY_RATED', "You've already rated this order.");

export const promoTaken = () => new AppError(409, 'PROMO_TAKEN', 'That code already exists.', { code: 'Already exists.' });

export const lastCourier = () => new AppError(409, 'LAST_COURIER', 'Keep at least one courier available, or customers cannot check out.');

export const orderChanged = () => new AppError(409, 'ORDER_CHANGED', 'This order was just changed. Reload the page and try again.');

const insertMovement = (q, m) => q.query(
  'INSERT INTO stock_movements (id, product_id, change, reason, by_user, at) VALUES ($1, $2, $3, $4, $5, $6)',
  [m.id, m.productId, m.change, m.reason, m.by ?? null, m.at],
);

/** `base`, or `base-2`, `base-3`… whichever the table does not have yet. */
async function freeSlug(q, table, base) {
  const { rows } = await q.query(`SELECT slug FROM ${table} WHERE slug = $1 OR slug LIKE $2`, [base, `${base}-%`]);
  const taken = new Set(rows.map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/** Turns unique violations from another server's write into the same 409s the routes give. */
async function catalogUnique(run) {
  try {
    return await run();
  } catch (err) {
    if (err.code !== '23505') throw err;
    const where = String(err.constraint ?? err.detail ?? err.message);
    if (where.includes('products_sku_key')) throw new AppError(409, 'SKU_TAKEN', 'Another product already uses that SKU.', { sku: 'Already used.' });
    if (where.includes('categories_name_ci')) throw new AppError(409, 'CATEGORY_TAKEN', 'A category with that name exists.', { name: 'Already exists.' });
    throw err;
  }
}

// Inside a transaction already (q has no .transaction), run on it; otherwise open one.
const inTransaction = (q, fn) => (q.transaction ? q.transaction(fn) : fn(q));

// No database (tests on mock data): chat files live in memory for the life of the process.
const memFiles = new Map();
const nullWrites = {
  touchUser: async () => {},
  recordVisit: async () => {},
  dropVisits: async () => {},
  addFishAlert: async () => {},
  dropFishAlerts: async () => {},
  insertChat: async () => {},
  markChatRead: async () => {},
  saveChatFile: async (id, contentType, data) => { memFiles.set(id, { contentType, data, at: Date.now() }); },
  chatFile: async (id) => memFiles.get(id) ?? null,
  dropChatFiles: async (before) => [...memFiles].filter(([, f]) => f.at < Date.parse(before)).map(([id]) => (memFiles.delete(id), id)),
  placeOrder: async () => ({ number: null, stock: null }),
  cancelOrder: async () => ({ stock: null }),
  updateOrder: async () => true,
  markReviewReminded: async () => true,
  insertPayment: async () => {},
  updatePayment: async () => {},
  insertProduct: async () => ({ lot: null, slug: null }),
  updateProduct: async () => null,
  adjustStock: async () => null,
  insertCategory: async () => ({ slug: null }),
  insertAddress: async () => ({ isDefault: null }),
  updateAddress: async () => {},
  deleteAddress: async () => ({ promotedId: undefined }),
  updateProfile: async () => {},
  updateCategory: async () => {},
  placeAppointment: async () => ({ number: null }),
  updateAppointment: async () => true,
  saveAppointmentSettings: async () => {},
  placeRefund: async () => ({ number: null }),
  updateRefund: async () => true,
  insertReview: async () => {},
  updateReview: async () => {},
  insertMessage: async () => {},
  insertRating: async () => {},
  updateRating: async () => {},
  saveStoreInfo: async () => {},
  insertFaq: async () => {},
  updateFaq: async () => {},
  deleteFaq: async () => {},
  insertPromo: async () => {},
  savePhoto: async () => new Date().toISOString(),
  deletePhoto: async () => {},
  saveStoreImage: async () => new Date().toISOString(),
  relabelStoreImage: async () => {},
  deleteStoreImage: async () => {},
  updatePromo: async () => {},
  updateShippingMethod: async () => {},
  updateMessage: async () => {},
  transaction: (fn) => fn(nullWrites),
};

import { AppError } from '../errors.js';
import {
  INSERT_PAYMENT, INSERT_PRODUCT, insertHistory, insertOrderRows, paymentParams, productParams, selectOrders,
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
        if (existing) return { existing };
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
     * history entry is saved. Returns { stock } with each product's new stock.
     */
    async cancelOrder(order, entry, { paymentStatus, trackingNumber = order.trackingNumber }) {
      return inTransaction(q, async (tx) => {
        const stock = {};
        for (const item of order.items) {
          const { rows } = await tx.query('UPDATE products SET stock = stock + $2 WHERE id = $1 RETURNING stock', [item.productId, item.quantity]);
          if (rows.length) stock[item.productId] = rows[0].stock;
        }
        await tx.query(`UPDATE payments SET status = 'expired', updated_at = $2 WHERE order_id = $1 AND status = 'pending'`, [order.id, entry.at]);
        await tx.query(
          `UPDATE orders SET status = 'cancelled', payment_status = $2, tracking_number = $3 WHERE id = $1`,
          [order.id, paymentStatus, trackingNumber ?? null],
        );
        await insertHistory(tx, order.id, entry);
        return { stock };
      });
    },

    /** Saves an order's status, payment status, payment reference and tracking number, plus an optional history entry. */
    async updateOrder(next, entry) {
      return inTransaction(q, async (tx) => {
        await tx.query(
          'UPDATE orders SET status = $2, payment_status = $3, payment_reference = $4, tracking_number = $5 WHERE id = $1',
          [next.id, next.status, next.paymentStatus, next.paymentReference ?? null, next.trackingNumber ?? null],
        );
        if (entry) await insertHistory(tx, next.id, entry);
      });
    },

    insertPayment: (p) => q.query(INSERT_PAYMENT, paymentParams(p)),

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

    /** Saves every editable field of a product, plus a stock movement when the stock changed. */
    async updateProduct(next, movement) {
      return inTransaction(q, async (tx) => {
        const [, , , sku, name, categoryId, type, price, stock, status, featured, bestSeller, , description,
          tail, color, sex, age, size, supply, art] = productParams(next);
        await catalogUnique(() => tx.query(
          `UPDATE products SET sku = $2, name = $3, category_id = $4, type = $5, price = $6, stock = $7, status = $8,
             featured = $9, best_seller = $10, description = $11, fish_tail = $12, fish_color = $13, fish_sex = $14,
             fish_age_months = $15, fish_size_cm = $16, supply = $17, art = $18
           WHERE id = $1`,
          [next.id, sku, name, categoryId, type, price, stock, status, featured, bestSeller, description,
            tail, color, sex, age, size, supply, art],
        ));
        if (movement) await insertMovement(tx, movement);
      });
    },

    /** Adds `change` to the stock unless that would go below zero. Returns the new stock. */
    async adjustStock(productId, change, movement) {
      return inTransaction(q, async (tx) => {
        const { rows } = await tx.query(
          'UPDATE products SET stock = stock + $2 WHERE id = $1 AND stock + $2 >= 0 RETURNING stock', [productId, change],
        );
        if (!rows.length) {
          const { rows: [p] } = await tx.query('SELECT stock FROM products WHERE id = $1', [productId]);
          throw new AppError(409, 'STOCK_NEGATIVE', `Only ${p?.stock ?? 0} in stock; you can remove at most ${p?.stock ?? 0}.`);
        }
        await insertMovement(tx, movement);
        return rows[0].stock;
      });
    },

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

    transaction: (fn) => inTransaction(q, (tx) => fn(bind(tx))),
  });
  return bind(db);
}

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
    if (where.includes('sku')) throw new AppError(409, 'SKU_TAKEN', 'Another product already uses that SKU.', { sku: 'Already used.' });
    if (where.includes('categories')) throw new AppError(409, 'CATEGORY_TAKEN', 'A category with that name exists.', { name: 'Already exists.' });
    throw err;
  }
}

// Inside a transaction already (q has no .transaction), run on it; otherwise open one.
const inTransaction = (q, fn) => (q.transaction ? q.transaction(fn) : fn(q));

const nullWrites = {
  placeOrder: async () => ({ number: null, stock: null }),
  cancelOrder: async () => ({ stock: null }),
  updateOrder: async () => {},
  insertPayment: async () => {},
  updatePayment: async () => {},
  insertProduct: async () => ({ lot: null, slug: null }),
  updateProduct: async () => {},
  adjustStock: async () => null,
  insertCategory: async () => ({ slug: null }),
  updateCategory: async () => {},
  transaction: (fn) => fn(nullWrites),
};

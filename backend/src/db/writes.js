import { AppError } from '../errors.js';
import { INSERT_PAYMENT, insertHistory, insertOrderRows, paymentParams, selectOrders } from './mirror.js';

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

    transaction: (fn) => inTransaction(q, (tx) => fn(bind(tx))),
  });
  return bind(db);
}

// Inside a transaction already (q has no .transaction), run on it; otherwise open one.
const inTransaction = (q, fn) => (q.transaction ? q.transaction(fn) : fn(q));

const nullWrites = {
  placeOrder: async () => ({ number: null, stock: null }),
  cancelOrder: async () => ({ stock: null }),
  updateOrder: async () => {},
  insertPayment: async () => {},
  updatePayment: async () => {},
  transaction: (fn) => fn(nullWrites),
};

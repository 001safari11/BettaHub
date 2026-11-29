import { describe, it, expect, beforeEach } from 'vitest';
import { createTestDb } from './helpers.js';

const USER = '00000000-0000-4000-8000-000000000001';

describe('catalog and orders schema', () => {
  let db;
  beforeEach(async () => {
    db = await createTestDb();
    await db.query(`INSERT INTO users (id, email, username, password_hash, full_name) VALUES ($1, 'c@x.ph', 'cust', 'h', 'C')`, [USER]);
    await db.query(`INSERT INTO categories (id, slug, name, kind) VALUES ('cat-f', 'fish', 'Fish', 'fish'), ('cat-s', 'supplies', 'Supplies', 'supply')`);
  });

  const product = (over = {}) => {
    const p = { id: 'prd-1', lot: 1, slug: 'p1', sku: 'SKU-1', type: 'fish', category: 'cat-f', stock: 1, tail: 'halfmoon', ...over };
    return db.query(
      `INSERT INTO products (id, lot, slug, sku, name, category_id, type, price, stock, status, fish_tail, fish_color, fish_sex, fish_age_months, fish_size_cm)
       VALUES ($1, $2, $3, $4, 'P', $5, $6, 100, $7, 'active', $8, $9, $10, $11, $12)`,
      [p.id, p.lot, p.slug, p.sku, p.category, p.type, p.stock, p.tail,
        p.tail ? 'red' : null, p.tail ? 'male' : null, p.tail ? 3 : null, p.tail ? 4 : null],
    );
  };

  const order = (over = {}) => {
    const o = { id: 'ord-1', number: 'BH-1', request: '11111111-1111-4111-8111-111111111111', subtotal: 100, discount: 0, fee: 50, total: 150, ...over };
    return db.query(
      `INSERT INTO orders (id, number, user_id, client_request_id, status, payment_status, shipping_method_id,
         ship_full_name, ship_phone, ship_line1, ship_city, ship_province, ship_postal_code,
         subtotal, discount, shipping_fee, total, created_at)
       VALUES ($1, $2, $3, $4, 'pending', 'unpaid', 'ship-jnt', 'A', '09171234567', 'L1', 'QC', 'MM', '1100', $5, $6, $7, $8, now())`,
      [o.id, o.number, USER, o.request, o.subtotal, o.discount, o.fee, o.total],
    );
  };

  it('rejects negative stock', async () => {
    await expect(product({ stock: -1 })).rejects.toMatchObject({ code: '23514' });
  });

  it('requires fish details on fish and forbids them on supplies', async () => {
    await expect(product({ tail: null })).rejects.toMatchObject({ code: '23514' });
    await expect(product({ type: 'supply', category: 'cat-s' })).rejects.toMatchObject({ code: '23514' });
  });

  it('allows one order per client request id per user', async () => {
    await order();
    await expect(order({ id: 'ord-2', number: 'BH-2' })).rejects.toMatchObject({ code: '23505' });
  });

  it('rejects an order whose total does not add up', async () => {
    await expect(order({ total: 999 })).rejects.toMatchObject({ code: '23514' });
  });

  it('rejects an unknown payment status', async () => {
    await order();
    await expect(db.query(
      `INSERT INTO payments (id, order_id, user_id, provider, provider_session_id, amount, status, created_at, updated_at)
       VALUES ('pay-1', 'ord-1', $1, 'xendit', 'ps-1', 150, 'refunded', now(), now())`, [USER],
    )).rejects.toMatchObject({ code: '23514' });
  });
});

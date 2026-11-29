# Backend Phase 2 — Catalog, Orders and Payments in Postgres Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Categories, products, stock movements, orders (with items and status history) and payments are stored in Postgres, checkout cannot oversell even across two server instances, and every existing API response stays byte-for-byte the same shape.

**Architecture:** Same pattern Phase 1 used for accounts. Postgres is the source of truth; at startup `loadStore` fills the existing in-memory `store` collections from it, so the ~40 read sites in the routes do not change. Every **write** goes through one module, `createWrites(db)`, which runs the SQL in a transaction **first** and only then lets the route change the in-memory object, so a failed write leaves memory untouched. Without a database (`makeApp` in tests), `createWrites(undefined)` runs the same callbacks with no-op SQL, so all current mock-mode tests keep passing unchanged. Shipping methods, promo codes, appointments, refunds, reviews and messages stay in the mock files (later phases); their ids are referenced as plain text.

**Tech Stack:** Existing: Node ESM, Express 5, zod 4, `pg`, `@electric-sql/pglite` (tests and local dev), vitest + supertest.

**Spec:** [skills.md](../../../skills.md) §7 (3NF, NUMERIC money, TIMESTAMPTZ, constrained statuses, transactional checkout, no overselling, order snapshots), [input/13-database-and-system.md](../../../input/13-database-and-system.md), [input/05-product-catalog.md](../../../input/05-product-catalog.md), [input/06-cart-and-checkout.md](../../../input/06-cart-and-checkout.md), [input/07-payment-integration.md](../../../input/07-payment-integration.md). Phase 1: [2026-11-28-backend-phase-1-foundation-auth.md](2026-11-28-backend-phase-1-foundation-auth.md).

## Global Constraints

- No API contract changes: every existing test in `backend/test/` passes unchanged in mock mode **and** against PGlite (Task 6).
- Ids keep their current text form (`cat-…`, `prd-…`, `ord-…`, `pay-…`, `stk-…`) so mock refunds, appointments and reviews still point at the right rows. Columns are `TEXT PRIMARY KEY`; users stay `UUID`.
- Money: `NUMERIC(12,2)` with `CHECK (>= 0)`. `pg` returns NUMERIC as a string: the mirror converts to `Number` so the API keeps sending `1480`, never `"1480.00"`.
- Timestamps `TIMESTAMPTZ`; the mirror returns ISO strings (`toISOString()`) as the store does today.
- Statuses are constrained text:
  - products.status: `active`, `inactive`; products.type and categories.kind: `fish`, `supply`
  - fish sex: `male`, `female`, `pair`; tail: `halfmoon`, `plakat`, `crowntail`, `veiltail`, `doubletail`
  - orders.status: `pending`, `processing`, `shipped`, `out_for_delivery`, `delivered`, `cancelled`
  - orders.payment_status: `unpaid`, `paid`, `refund_due`, `refunded`, `partially_refunded`
  - payments.status: `pending`, `paid`, `expired`, `needs_review`
- Order items and totals are intentional snapshots (name, SKU, unit price, subtotal, discount, shipping fee, total as charged). Say so in a SQL comment.
- Demo data from `mock/` is seeded only outside production and only into empty tables, exactly like the demo accounts.
- Shortcut kept from Phase 1: the in-memory mirror is per process. Writes that must be safe across instances (stock, unique SKU, duplicate checkout submits) are enforced by SQL, not by the mirror.

## Review Focus

1. **Last unit, two servers:** two app instances on one database each sell the last fish at the same moment → one 201, one 409 `STOCK_CHANGED`, database stock 0, never -1. → Task 3 test.
2. **Double submit across instances:** the same `clientRequestId` posted to two instances at once → one order row; the second answer is 200 with the same order number, not a 500 from the unique constraint. → Task 3 test.
3. **Money as numbers:** after a restart, `GET /api/account/orders` returns `total: 1480` (a number) and product `price: 450`. → Task 2 test.
4. **Failed write leaves memory alone:** a write the database refuses (e.g. a SKU taken by another instance) answers 409 and the in-memory product is unchanged. → Task 5 test.
5. **Restart keeps state:** an order placed then cancelled, a paid payment, and an admin stock adjustment all read back the same after a restart, with stock back on sale. → Tasks 3, 4, 5 tests.

---

## File Structure

```
backend/
  migrations/0002_catalog_orders.sql   # tables below
  src/db/mirror.js                     # loadStore(db, store, { seedDemo }) → fills store from Postgres; seeds mock data when empty
  src/db/writes.js                     # createWrites(db) → every write to these tables, transactional
  src/app.js                           # passes `writes` to routers
  src/server.js                        # loadStore after loadUsers
  src/routes/orders.js  src/payments/settle.js  src/routes/payments.js
  src/routes/admin.js  src/routes/refunds.js    # call writes.* before mutating memory
  test/helpers.js                      # makePgApp loads the full store; TEST_DB=pglite runs makeApp on PGlite
  test/mirror.test.js  test/checkout-postgres.test.js  test/orders-postgres.test.js
  test/payments-postgres.test.js  test/admin-postgres.test.js
```

---

### Task 1: Schema

**Files:**
- Create: `backend/migrations/0002_catalog_orders.sql`, `backend/test/schema-catalog.test.js`
- Modify: `backend/test/migrate.test.js` (expects `['0001_auth.sql', '0002_catalog_orders.sql']`)

Tables (exact):
- `categories`: `id TEXT PK`, `slug TEXT NOT NULL UNIQUE`, `name TEXT NOT NULL`, `kind` (constrained), `description TEXT NOT NULL DEFAULT ''`; unique index on `lower(name)`.
- `products`: `id TEXT PK`, `lot INT NOT NULL UNIQUE`, `slug TEXT NOT NULL UNIQUE`, `sku TEXT NOT NULL UNIQUE`, `name`, `category_id TEXT NOT NULL REFERENCES categories`, `type`, `price NUMERIC(12,2)`, `stock INT NOT NULL CHECK (stock >= 0)`, `status`, `featured BOOL`, `best_seller BOOL`, `sold_count INT NOT NULL DEFAULT 0 CHECK (>= 0)`, `description TEXT`, `fish_tail`, `fish_color`, `fish_sex`, `fish_age_months INT`, `fish_size_cm NUMERIC(4,1)` (all fish columns NULL for supplies; `CHECK ((type = 'fish') = (fish_tail IS NOT NULL))`), `supply JSONB` and `art JSONB` (display hints only, documented as such), `created_at`, `updated_at` with the Phase 1 `set_updated_at()` trigger.
- `stock_movements`: `id TEXT PK`, `product_id TEXT NOT NULL REFERENCES products`, `change INT NOT NULL CHECK (change <> 0)`, `reason TEXT NOT NULL`, `by_user UUID REFERENCES users`, `at TIMESTAMPTZ NOT NULL`; index `(product_id, at)`.
- `orders`: `id TEXT PK`, `number TEXT NOT NULL UNIQUE`, `user_id UUID NOT NULL REFERENCES users`, `client_request_id UUID`, `UNIQUE (user_id, client_request_id)`, `status`, `payment_status`, `payment_reference TEXT`, `shipping_method_id TEXT NOT NULL` (no FK: shipping methods are still mock data), `tracking_number TEXT`, `ship_full_name`, `ship_phone`, `ship_line1`, `ship_city`, `ship_province`, `ship_postal_code` (all `TEXT NOT NULL`), `subtotal`, `discount`, `shipping_fee`, `total` (NUMERIC), `promo_code TEXT`, `created_at`; `CHECK (total = subtotal - discount + shipping_fee)`; index `(user_id, created_at)`.
- `order_items`: `order_id TEXT REFERENCES orders ON DELETE CASCADE`, `line_no INT`, PK `(order_id, line_no)`, `product_id TEXT NOT NULL REFERENCES products`, `name`, `sku`, `unit_price NUMERIC`, `quantity INT CHECK (quantity BETWEEN 1 AND 99)`.
- `order_status_history`: `id BIGINT GENERATED ALWAYS AS IDENTITY PK`, `order_id TEXT NOT NULL REFERENCES orders ON DELETE CASCADE`, `status` (order statuses), `at TIMESTAMPTZ NOT NULL`, `by_user UUID REFERENCES users`, `note TEXT`, `reason TEXT`.
- `payments`: `id TEXT PK`, `order_id TEXT NOT NULL REFERENCES orders`, `user_id UUID NOT NULL REFERENCES users`, `provider TEXT NOT NULL`, `provider_session_id TEXT NOT NULL UNIQUE`, `amount NUMERIC`, `currency TEXT NOT NULL DEFAULT 'PHP'`, `status`, `checkout_url TEXT`, `expires_at`, `paid_at`, `created_at`, `updated_at`; index on `order_id`.

- [ ] **Step 1: Write failing tests** in `test/schema-catalog.test.js` against `createTestDb()`:
  - inserting a product with `stock = -1` rejects with `code === '23514'`.
  - inserting a fish product without `fish_tail` rejects `23514`; a supply with `fish_tail` rejects `23514`.
  - two orders with the same `(user_id, client_request_id)` reject `23505`.
  - an order whose `total` ≠ `subtotal - discount + shipping_fee` rejects `23514`.
  - `payments.status = 'refunded'` rejects `23514`.
- [ ] **Step 2:** `npm test -- schema-catalog` → FAIL (tables missing).
- [ ] **Step 3:** Write `0002_catalog_orders.sql`; update `migrate.test.js`.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat(db): catalog, orders and payments schema`.

### Task 2: Mirror — load and seed

**Files:**
- Create: `backend/src/db/mirror.js`, `backend/test/mirror.test.js`
- Modify: `backend/src/server.js` (call after `loadUsers`), `backend/test/helpers.js` (`makePgApp` calls it), `backend/src/app.js` (health `dataSource`: `'postgres (accounts, catalog, orders, payments) + mock'` when `db`)

**Interfaces:**
- Produces: `loadStore(db, store, { seedDemo }) → Promise<void>`. Replaces `store.categories`, `store.products`, `store.stockMovements`, `store.orders`, `store.payments` with rows read from Postgres, mapped to **exactly** today's object shapes (camelCase keys, `fish: { tail, color, sex, ageMonths, sizeCm }` or absent, `items: [{ productId, name, sku, unitPrice, quantity }]`, `shippingAddress: { fullName, phone, line1, city, province, postalCode }`, `statusHistory: [{ status, at, by?, note?, reason? }]`, numbers for money, ISO strings for times). When `seedDemo` and the `products` table is empty, it first inserts the mock collections already in `store` (one transaction, categories → products → orders → items/history → payments), then reads back.
- Must be called after `loadUsers` (orders reference users).

- [ ] **Step 1: Write failing tests** in `test/mirror.test.js`:
  - `seeds then round-trips`: a store from `createMockStore`, `loadUsers` + `loadStore(..., { seedDemo: true })` on a fresh PGlite → each of the five collections `toEqual` the mock JSON collection (ignoring key order; mock orders without `statusHistory` load as `[]` — normalise the expectation the same way).
  - `money comes back as numbers`: `typeof store.orders[0].total === 'number'`, `store.products[0].price === 450`.
  - `second load does not seed again`: run `loadStore` twice with `seedDemo` → `SELECT count(*) FROM products` is 18.
  - `production does not seed`: `seedDemo: false` on an empty database → `store.products` is `[]`.
  - via `makePgApp`: `GET /api/account/orders` as the demo customer returns `total: 1480` for `BH-1001`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `mirror.js`; wire `server.js`, `helpers.js`, `app.js`.
- [ ] **Step 4:** `npm test` → all pass (the health test in mock mode is unchanged).
- [ ] **Step 5:** Commit `feat(db): load catalog, orders and payments from Postgres`.

### Task 3: Writes module and checkout

**Files:**
- Create: `backend/src/db/writes.js`, `backend/test/checkout-postgres.test.js`
- Modify: `backend/src/app.js` (`createApp({ ..., writes = createWrites(db) })`, pass `writes` to `ordersRouter`, `paymentsRouter`, `adminRouter`, `refundsRouter`), `backend/src/routes/orders.js` (`POST /orders`)

**Interfaces:**
- Produces: `createWrites(db) → Writes`, where every method is `async`, runs inside one transaction when given several statements, and with `db` undefined resolves without SQL (except where noted). Later tasks use exactly these names:
  - `placeOrder(order) → Promise<void>`: for each item `UPDATE products SET stock = stock - $q WHERE id = $1 AND status = 'active' AND stock >= $q`; if any update hits 0 rows, roll back and throw `AppError(409, 'STOCK_CHANGED', 'Some items in your cart changed. Please review your cart.')`. Then insert the order, its items and the first history row. A `23505` on `(user_id, client_request_id)` throws `AppError(409, 'DUPLICATE_REQUEST')` (internal: the route turns it into "return the existing order").
  - `findOrderByRequest(userId, clientRequestId) → Promise<order | null>` (mirror shape; `null` without a db).
  - `cancelOrder(order, entry, { paymentStatus }) → Promise<void>`: puts every item's quantity back on its product, marks the order's `pending` payments `expired`, sets `status = 'cancelled'` and the given `payment_status`, inserts `entry` into history.
  - `updateOrder(order, entry?) → Promise<void>`: writes `status`, `payment_status`, `payment_reference`, `tracking_number`; inserts `entry` when given.
  - `insertPayment(payment)`, `updatePayment(payment)` → `Promise<void>`.
  - `insertProduct(product, movement?)`, `updateProduct(product, movement?)`, `insertCategory(category)`, `updateCategory(category)` → `Promise<void>`; unique violations throw the same `AppError`s the routes throw today (`SKU_TAKEN`, `CATEGORY_TAKEN`).
  - `adjustStock(productId, change, movement) → Promise<number>`: `UPDATE … SET stock = stock + $2 WHERE id = $1 AND stock + $2 >= 0 RETURNING stock`; 0 rows → `AppError(409, 'STOCK_NEGATIVE', …)` with today's message. Without a db it returns `NaN` and the route keeps its in-memory check.
  - `transaction(fn: (w: Writes) => Promise<T>) → Promise<T>`: the same methods bound to one transaction, for callers that combine them (payment expiry + order cancel).
- Route rule (all tasks): build the new values, `await writes.<method>(...)`, **then** mutate the in-memory objects. Never mutate first.

- [ ] **Step 1: Write failing tests** in `test/checkout-postgres.test.js` (two `makePgApp(db)` instances on one `createTestDb()`):
  - `places an order that survives a restart`: place an order, build a third app on the same db → the order is in `GET /api/account/orders`, product stock in the database dropped by the quantity.
  - `last unit, two instances`: set `prd-001` stock to 1 in the database and in both mirrors; both instances post an order for 1 at once → statuses sorted `[201, 409]`, the 409 has `error.code === 'STOCK_CHANGED'`, `SELECT stock` is 0.
  - `double submit, two instances`: the same body and `clientRequestId` to both at once → statuses `[200, 201]` or `[201, 201]` with the same `order.number`; `SELECT count(*) FROM orders WHERE client_request_id = $1` is 1.
  - `failed order leaves memory alone`: stock 1 in the database but 5 in one mirror; ordering 3 there → 409 and that mirror's `stock` is still 5 and `store.orders` length unchanged.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `writes.js` (all methods above; later tasks only call them) and the checkout route: keep the in-memory `quoteCart` check for the friendly `issues` list, then `await writes.placeOrder(order)`; on `DUPLICATE_REQUEST` answer 200 with `findOrderByRequest`'s order (adding it to the mirror if missing); on success decrement memory stock and push the order.
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat(orders): transactional checkout in Postgres`.

### Task 4: Order changes and payments

**Files:**
- Create: `backend/test/orders-postgres.test.js`, `backend/test/payments-postgres.test.js`
- Modify: `backend/src/routes/orders.js` (customer cancel), `backend/src/routes/admin.js` (status, tracking), `backend/src/routes/refunds.js` (order `paymentStatus` on refund sent), `backend/src/routes/payments.js` (create session), `backend/src/payments/settle.js` (`settleSession` and `releaseStock` take `writes`)

**Interfaces:**
- Consumes: Task 3's `cancelOrder`, `updateOrder`, `insertPayment`, `updatePayment`, `transaction`.
- `settleSession(store, provider, sessionId, writes)`: after the provider answer, compute the new payment (and order) state, write it with `writes.transaction` (`updatePayment` + `updateOrder`, or `updatePayment` + `cancelOrder` for an expired checkout), then apply to memory. `releaseStock(store, order)` stays as the memory-only half of `cancelOrder`.

- [ ] **Step 1: Write failing tests:**
  - `orders-postgres`: customer cancels an unpaid order → after restart the order is `cancelled` with a `cancelled` history entry and the product stock is back; the customer places and pays a new order (demo provider), then the admin moves it `processing → shipped` with tracking number `JT-TEST-1` → after restart status, tracking number and history (with `by` = the admin's id) are intact; admin cancels another paid order with a note → after restart `paymentStatus === 'refund_due'`; marking a refund sent → after restart the order `paymentStatus` is `refunded` or `partially_refunded` as today.
  - `payments-postgres` (demo provider): pay an order, complete it through the demo provider and settle → after restart the payment is `paid` with `paidAt` and the order is `processing`; an expired session → after restart the order is `cancelled` with reason `payment_expired` and stock released; settling the same session twice changes nothing the second time.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Change each route/settle path to "write, then mutate".
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat(orders): persist cancellations, status changes and payments`.

### Task 5: Admin catalog

**Files:**
- Create: `backend/test/admin-postgres.test.js`
- Modify: `backend/src/routes/admin.js` (product create/edit/stock, category create/edit)

**Interfaces:**
- Consumes: Task 3's `insertProduct`, `updateProduct`, `adjustStock`, `insertCategory`, `updateCategory`.

- [ ] **Step 1: Write failing tests:**
  - create a fish product, edit its price and stock, adjust stock by -1 with a reason → after restart the product, its price and its three stock movements (`Initial stock`, `Edited in product form`, the reason) read back, newest first in `GET /api/admin/products/:id`.
  - `SKU race`: instance A creates SKU `BH-F-900`; instance B (whose mirror lacks it) creates the same SKU → 409 `SKU_TAKEN` and B's `store.products` length unchanged.
  - `stock floor across instances`: database stock 1, both mirrors 1; each instance removes 1 at once → `[200, 409]`, database stock 0.
  - create and rename a category → after restart the new name shows and the slug is unchanged.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Change the five admin handlers to "write, then mutate".
- [ ] **Step 4:** `npm test` → all pass.
- [ ] **Step 5:** Commit `feat(admin): persist products, stock and categories`.

### Task 6: Whole suite on Postgres, docs

**Files:**
- Create: `backend/vitest.config.js`: `defineConfig(({ mode }) => ({ test: { env: { TEST_DB: mode === 'pg' ? 'pglite' : '' } } }))`
- Modify: `backend/test/helpers.js`, every `backend/test/*.test.js` that calls `makeApp`, `backend/package.json` (script `"test:pg": "vitest run --mode pg"`, which works the same in PowerShell and bash), `README.md` (What works now; the "Supabase database" row in Pending configuration lists what is now in Postgres)

**Interfaces:**
- `makeApp(options) → Promise<{ app, store, payments }>` becomes `async`: with `TEST_DB === 'pglite'` it is `makePgApp(await createTestDb(), options)`, otherwise today's mock app. Every caller changes from `makeApp(` to `await makeApp(` (all callers are already inside `async` test functions; no other edits to the tests).

- [ ] **Step 1:** Add `vitest.config.js`, make `makeApp` async with the PGlite switch, update the callers, add the `test:pg` script.
- [ ] **Step 2:** `npm run test:pg` → every existing test passes against PGlite. Any failure is a Task 2–5 bug: fix it there, not in the test.
- [ ] **Step 3:** `npm test`, `npm run test:pg`, `npm run lint`, and in `frontend/` `npm run build` → all pass.
- [ ] **Step 4:** Manual check in the browser on local PGlite: place an order, restart the backend, the order and the lowered stock are still there; cancel it, restart, stock is back.
- [ ] **Step 5:** Commit `test: run the full suite on Postgres; docs for phase 2`.

## After Phase 2

Not in this plan: shipping methods and promo codes (Phase 4 tables), appointments (Phase 7), refunds/reviews/messages (Phases 6 and 8), product images in Supabase Storage (needs a bucket), and dropping the in-memory mirror for direct queries.

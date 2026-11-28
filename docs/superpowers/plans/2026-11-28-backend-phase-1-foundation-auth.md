# Backend Phase 1 — Foundation and Authentication Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Express API with a migrated Postgres schema for users, sessions and password-reset OTPs, and working signup, login (username or email), role-based redirect, refresh, logout, and OTP password reset.

**Architecture:** `backend/` is a Node ESM Express 5 app built by `createApp(deps)` so tests inject a database, mailer, clock and config. Data access goes through a tiny `db.query(text, params) → { rows }` interface: `pg` in production (Supabase connection string), PGlite (real Postgres compiled to WASM, no install) in tests, so every SQL statement and migration is tested against Postgres. Auth is **application-managed** (decision required by skills.md §7): one `users` table is the only identity system; Supabase is used as plain Postgres.

**Tech Stack:** Node 26, Express 5, zod 4, argon2 (argon2id), jsonwebtoken, pg, @electric-sql/pglite, helmet, cors, cookie-parser, express-rate-limit, dotenv; vitest + supertest; ESLint 9 flat config.

**Spec:** [input/01-login-and-signup.md](../../../input/01-login-and-signup.md), [input/13-database-and-system.md](../../../input/13-database-and-system.md), [input/15-development-instructions.md](../../../input/15-development-instructions.md), standards in [skills.md](../../../skills.md) §5–§8.

## Global Constraints

- Login accepts username **or** email plus password; one endpoint for customers and admins.
- Redirect by role: `customer` → `/account`, `admin` → `/admin` (returned as `redirectTo` in the login response).
- Password reset is by OTP sent through Brevo, called from the backend. Brevo is "to be integrated later": without `BREVO_API_KEY` the mailer runs in labeled demo mode.
- OTP: 6 digits from `crypto.randomInt`, stored only as HMAC-SHA256 with `OTP_SECRET`, expires after 10 minutes, max 5 wrong attempts, max 3 OTP requests per account per 15 minutes. OTP values are never logged.
- Passwords hashed with argon2id. Password length 8–128. Username 3–30 chars, `^[a-z0-9_]+$` after lowercasing. Email and username are stored lowercased and are unique.
- Role is never taken from the client; signup always creates `customer`. Admins are created only by the `npm run create-admin` script.
- Timestamps are `TIMESTAMPTZ` (UTC). Statuses/roles are constrained values.
- Secrets only from environment variables; `.env` is git-ignored; `.env.example` lists every variable with placeholder values.
- Error body shape everywhere: `{ "error": { "code": string, "message": string, "fields"?: { [field]: string } } }`.
- All queries parameterized (`$1, $2…`); no string-built SQL.

## Review Focus

1. **Case of email/username:** signing up as `Ana@Mail.com` then logging in with `ana@mail.com` must work; signing up again as `ANA@mail.com` must give 409, not a second account. → Task 3 and Task 4 tests.
2. **Racing duplicate signups:** two signups with the same email at once must give one 201 and one 409, never a 500 from the unique-constraint error. → Task 3 test.
3. **Forgot password for an unknown email:** returns the same 200 body as for a real account (no account discovery). → Task 5 test.
4. **OTP abuse:** after 5 wrong codes, the correct code is refused too; an expired code is refused; a used code can't be reused. → Task 5 tests.
5. **Role escalation:** a signup body containing `"role": "admin"` still creates a customer; a customer token on an admin-only route gets 403; a refresh token used after logout gets 401. → Task 3 and Task 4 tests.

---

## File Structure

```
backend/
  package.json  eslint.config.js  vitest.config.js  .env.example  .gitignore  README.md
  migrations/0001_auth.sql
  scripts/migrate.js  scripts/create-admin.js
  src/
    server.js            # reads config, connects pg, listens
    app.js               # createApp(deps)
    config.js            # loadConfig(env) — zod-validated
    errors.js            # AppError, errorHandler, notFound
    db/pg.js             # createPgDb(connectionString)
    db/migrate.js        # runMigrations(db, dir)
    lib/validate.js      # validate(schema) middleware
    auth/passwords.js    # hashPassword, verifyPassword
    auth/tokens.js       # signAccessToken, verifyAccessToken, newRefreshToken, hashToken
    auth/users.repo.js   # user queries
    auth/sessions.repo.js
    auth/otp.repo.js
    auth/auth.service.js # signup, login, refresh, logout, forgot, reset
    auth/auth.routes.js
    auth/middleware.js   # requireAuth, requireRole
    mail/mailer.js       # createMailer(config) → Brevo or demo
  test/
    helpers.js           # createTestDb(), createTestApp(overrides)
    health.test.js  migrate.test.js  signup.test.js  login.test.js  password-reset.test.js
```

---

### Task 1: Backend scaffold, config, errors, health check

**Files:**
- Create: `backend/package.json`, `backend/eslint.config.js`, `backend/vitest.config.js`, `backend/.gitignore`, `backend/src/config.js`, `backend/src/errors.js`, `backend/src/app.js`, `backend/src/server.js`, `backend/test/helpers.js` (app part only), `backend/test/health.test.js`, repo-root `.gitignore`

**Interfaces:**
- Produces: `loadConfig(env: Record<string,string>) → Config` where `Config = { nodeEnv, port, databaseUrl, jwtSecret, otpSecret, corsOrigins: string[], brevoApiKey?, mailFrom, mailMode: 'brevo'|'demo', cookieSecure: boolean }`. Throws `Error('Invalid config: <keys>')` when `JWT_SECRET` or `OTP_SECRET` is missing or shorter than 32 chars, or when `NODE_ENV=production` and `mailMode` would be `demo`.
- Produces: `class AppError extends Error { constructor(status: number, code: string, message: string, fields?: object) }`, `errorHandler`, `notFound`.
- Produces: `createApp({ db, mailer, config, now = () => new Date() }) → express.Application`, mounting routers under `/api`.

- [ ] **Step 1:** `git init` at repo root; root `.gitignore` with `node_modules/`, `.env`, `.env.*` except `!.env.example`, `coverage/`. In `backend/`: `npm init`, `"type": "module"`, scripts `dev` (`node --watch src/server.js`), `start`, `test` (`vitest run`), `lint` (`eslint .`), `migrate`, `create-admin`; install deps listed in Tech Stack.
- [ ] **Step 2: Write failing tests** in `test/health.test.js`:
  - `GET /api/health` → 200, body `{ status: 'ok' }`.
  - `GET /api/nope` → 404, body `{ error: { code: 'NOT_FOUND', message: expect.any(String) } }`.
  - a route that throws a plain `Error` → 500, body `error.code === 'INTERNAL'`, and the message does not contain the thrown text.
  - `loadConfig({})` throws matching `/JWT_SECRET/`; `loadConfig({ ...valid, NODE_ENV: 'production' })` without `BREVO_API_KEY` throws matching `/BREVO_API_KEY/`.
- [ ] **Step 3:** Run `npm test` → FAIL (modules missing).
- [ ] **Step 4:** Implement. `createApp` applies `helmet()`, `cors({ origin: config.corsOrigins, credentials: true })`, `express.json({ limit: '100kb' })`, `cookieParser()`, routes, `notFound`, `errorHandler`. `errorHandler` maps `AppError` to its status/body; anything else logs `err.stack` and returns 500 `INTERNAL`.
- [ ] **Step 5:** Run `npm test` and `npm run lint` → PASS, no lint errors.
- [ ] **Step 6:** Commit `feat(backend): scaffold express app with config and error handling`.

### Task 2: Database adapter, migration runner, auth schema

**Files:**
- Create: `backend/src/db/pg.js`, `backend/src/db/migrate.js`, `backend/migrations/0001_auth.sql`, `backend/scripts/migrate.js`, `backend/test/migrate.test.js`
- Modify: `backend/test/helpers.js` (add `createTestDb`)

**Interfaces:**
- Produces: `Db = { query(text: string, params?: unknown[]) → Promise<{ rows: object[] }>, transaction<T>(fn: (tx: Db) => Promise<T>) → Promise<T>, close() }`.
- Produces: `createPgDb(connectionString) → Db` (pg `Pool`, SSL `rejectUnauthorized: false` only when the URL host ends with `supabase.co` or `supabase.com`).
- Produces: `runMigrations(db: Db, dir: string) → Promise<string[]>` (names applied this run), tracking in `schema_migrations(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`, each file in its own transaction, files sorted by name.
- Produces: `createTestDb() → Promise<Db>`: new in-memory PGlite, migrations applied.

Schema `0001_auth.sql` (exact columns):
- `users`: `id UUID PK DEFAULT gen_random_uuid()`, `email TEXT NOT NULL UNIQUE CHECK (email = lower(email))`, `username TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,30}$')`, `password_hash TEXT NOT NULL`, `role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','admin'))`, `full_name TEXT NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100)`, `is_active BOOLEAN NOT NULL DEFAULT true`, `created_at`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- `sessions`: `id UUID PK`, `user_id UUID NOT NULL REFERENCES users ON DELETE CASCADE`, `token_hash TEXT NOT NULL UNIQUE`, `expires_at TIMESTAMPTZ NOT NULL`, `revoked_at TIMESTAMPTZ`, `created_at`; index on `user_id`.
- `password_reset_otps`: `id UUID PK`, `user_id UUID NOT NULL REFERENCES users ON DELETE CASCADE`, `code_hash TEXT NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`, `attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0)`, `used_at TIMESTAMPTZ`, `created_at`; index on `(user_id, created_at)`.
- Trigger `set_updated_at` on `users`.

- [ ] **Step 1: Write failing tests** in `test/migrate.test.js`:
  - `runMigrations` on a fresh PGlite returns `['0001_auth.sql']`; a second run returns `[]`.
  - inserting two users with the same `email` rejects with a Postgres error whose `code === '23505'`.
  - inserting `role = 'owner'` rejects (`code === '23514'`); inserting `email = 'A@b.com'` rejects (`23514`).
  - updating a user changes `updated_at`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement adapter, runner, SQL, and `scripts/migrate.js` (loads `.env`, `createPgDb(DATABASE_URL)`, prints applied names).
- [ ] **Step 4:** Run `npm test` → PASS.
- [ ] **Step 5:** Commit `feat(backend): add migration runner and auth schema`.

### Task 3: Signup

**Files:**
- Create: `backend/src/lib/validate.js`, `backend/src/auth/passwords.js`, `backend/src/auth/users.repo.js`, `backend/src/auth/auth.service.js` (signup only), `backend/src/auth/auth.routes.js`, `backend/test/signup.test.js`

**Interfaces:**
- Consumes: `Db`, `AppError`, `createApp`.
- Produces: `hashPassword(plain) → Promise<string>`, `verifyPassword(hash, plain) → Promise<boolean>`.
- Produces: `usersRepo(db)` with `create({ email, username, passwordHash, fullName }) → User`, `findByEmail(email)`, `findByUsername(username)`, `findById(id)`, `updatePassword(id, passwordHash)`. `User` returned to callers never includes `password_hash` except from `findByEmail/findByUsername` used by login.
- Produces: `POST /api/auth/signup` body `{ fullName, username, email, password }` → 201 `{ user: { id, fullName, username, email, role } }`. Unknown body keys are stripped (zod `.strip()`), so `role` is ignored.
- Produces: `validate(schema)` → 400 `{ error: { code: 'VALIDATION', message, fields } }`.

- [ ] **Step 1: Write failing tests** in `test/signup.test.js`:
  - valid body → 201, `role === 'customer'`, response has no `password` or `passwordHash` key, DB row's `password_hash` starts with `$argon2id$`.
  - body with `role: 'admin'` → 201 and `role === 'customer'`.
  - `email: 'Ana@Mail.com'`, `username: 'Ana_B'` → stored as `ana@mail.com` / `ana_b`; second signup with `ANA@mail.com` → 409 `{ error.code: 'EMAIL_TAKEN' }`; same username, other case → 409 `USERNAME_TAKEN`.
  - two parallel signups with the same email (`Promise.all`) → statuses sorted equal `[201, 409]`.
  - password `'short'` → 400, `fields.password` defined; invalid email → 400 `fields.email`; username `'a b'` → 400 `fields.username`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Service pre-checks existence for the friendly error and also maps Postgres `23505` (constraint name contains `email` or `username`) to the same 409s so the race in the test is covered.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(auth): customer signup`.

### Task 4: Login, tokens, refresh, logout, me, role middleware

**Files:**
- Create: `backend/src/auth/tokens.js`, `backend/src/auth/sessions.repo.js`, `backend/src/auth/middleware.js`, `backend/test/login.test.js`
- Modify: `backend/src/auth/auth.service.js`, `backend/src/auth/auth.routes.js`, `backend/src/app.js` (login rate limit)

**Interfaces:**
- Produces: `signAccessToken({ id, role }, config) → string` (HS256, `expiresIn: '15m'`, claims `sub`, `role`), `verifyAccessToken(token, config) → { sub, role }` (throws `AppError(401,'UNAUTHENTICATED')`), `newRefreshToken() → string` (32 random bytes, base64url), `hashToken(t) → string` (sha256 hex).
- Produces: `requireAuth` (reads `Authorization: Bearer`, sets `req.user = { id, role }`), `requireRole(...roles)` → 403 `FORBIDDEN`.
- Produces endpoints:
  - `POST /api/auth/login` `{ identifier, password }` → 200 `{ accessToken, user, redirectTo }` and sets cookie `bh_refresh` (httpOnly, `sameSite: 'lax'`, `secure: config.cookieSecure`, `path: '/api/auth'`, 7 days). Bad credentials or inactive user → 401 `INVALID_CREDENTIALS` with message `Incorrect username/email or password.`
  - `POST /api/auth/refresh` (cookie) → 200 `{ accessToken, user }`, rotates the refresh token (old session revoked, new cookie).
  - `POST /api/auth/logout` → 204, revokes the session, clears cookie.
  - `GET /api/auth/me` (requireAuth) → 200 `{ user }`.
- Login rate limit: `express-rate-limit` 10 requests / 15 min per IP on `/api/auth/login`; `createApp` accepts `config.rateLimit === false` to disable in tests.

- [ ] **Step 1: Write failing tests** in `test/login.test.js` (a test-only route `GET /api/test/admin-only` with `requireAuth, requireRole('admin')`, mounted through a `createTestApp({ extraRoutes })` option):
  - login with username → 200, `redirectTo === '/account'`, `set-cookie` contains `bh_refresh=` and `HttpOnly`.
  - login with email in different case → 200.
  - admin user (inserted with role `admin`) → `redirectTo === '/admin'`.
  - wrong password and unknown identifier → both 401 with identical bodies.
  - `GET /api/auth/me` with token → user; without → 401.
  - customer token on admin-only route → 403; admin token → 200.
  - refresh with cookie → 200 and a new cookie; reusing the old cookie → 401.
  - logout then refresh with that cookie → 401.
  - expired access token (sign with `now` 16 minutes in the past via `vi.setSystemTime`) → 401.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. `redirectTo` comes from a single map `{ customer: '/account', admin: '/admin' }` in `auth.service.js`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(auth): login, refresh rotation, logout and role guard`.

### Task 5: Forgot password and OTP reset

**Files:**
- Create: `backend/src/auth/otp.repo.js`, `backend/src/mail/mailer.js`, `backend/test/password-reset.test.js`
- Modify: `backend/src/auth/auth.service.js`, `backend/src/auth/auth.routes.js`

**Interfaces:**
- Produces: `createMailer(config) → { mode: 'brevo'|'demo', sendPasswordResetOtp({ to, name, code }) → Promise<{ demoCode?: string }> }`. Brevo mode POSTs to `https://api.brevo.com/v3/smtp/email` with header `api-key`. Demo mode sends nothing, logs `[mail:demo] password reset OTP generated for user <id>` (no code, no email), and returns `{ demoCode: code }`.
- Produces endpoints:
  - `POST /api/auth/password/forgot` `{ email }` → always 200 `{ message: 'If an account exists for that email, we sent a 6-digit code. It expires in 10 minutes.' }`. In demo mode, when a code was really created, the body also has `demo: { code }`. Requests past 3 per account per 15 min create nothing and return the same message.
  - `POST /api/auth/password/reset` `{ email, code, newPassword }` → 200 `{ message: 'Password updated. You can now log in.' }`; on success marks the OTP used, invalidates the user's other OTPs, updates the hash, revokes all sessions. Failures → 400 `INVALID_CODE` (wrong, expired, used, or locked) with message `That code is invalid or has expired. Request a new one.`
- Uses the latest unused OTP for the user; each wrong attempt increments `attempts`; `attempts >= 5` counts as locked. The compare uses `crypto.timingSafeEqual`.

- [ ] **Step 1: Write failing tests** in `test/password-reset.test.js` (demo mailer):
  - forgot for a real email → 200, `demo.code` matches `/^\d{6}$/`; DB `code_hash` ≠ the code.
  - forgot for an unknown email → 200 with the same `message` and no `demo` key.
  - reset with the right code → 200; login with the new password works and with the old one gets 401; the pre-reset refresh cookie gets 401.
  - same code a second time → 400 `INVALID_CODE`.
  - 5 wrong codes, then the right one → 400.
  - right code after 11 minutes (`vi.setSystemTime`) → 400.
  - 4th forgot request within 15 min → 200 with no `demo` key and still only 3 OTP rows.
  - a spy on `console.log/info/warn/error` during forgot never receives a string containing the code.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(auth): OTP password reset with Brevo and demo mailer`.

### Task 6: Admin seed script, env example, docs, final verification

**Files:**
- Create: `backend/scripts/create-admin.js`, `backend/.env.example`, `backend/README.md`

**Interfaces:**
- Consumes: `createPgDb`, `usersRepo`, `hashPassword`.
- `npm run create-admin -- --email <e> --username <u> --name "<n>"` prompts for the password on the terminal with hidden input (never a CLI argument, so it stays out of shell history), creates a user with role `admin`, or exits 1 with a message if the email/username exists.

- [ ] **Step 1:** Write `.env.example`: `NODE_ENV=development`, `PORT=4000`, `DATABASE_URL=postgresql://postgres:<password>@<host>:5432/postgres`, `JWT_SECRET=<at least 32 random characters>`, `OTP_SECRET=<at least 32 random characters>`, `CORS_ORIGINS=http://localhost:5173`, `BREVO_API_KEY=`, `MAIL_FROM=BettaHub <no-reply@example.com>`.
- [ ] **Step 2:** Write `README.md`: setup, scripts, endpoint table for this phase, and a "Pending configuration" section: Supabase project + `DATABASE_URL` not yet set; Brevo in demo mode until `BREVO_API_KEY` is set.
- [ ] **Step 3:** Run `npm run lint` and `npm test` → all pass, 0 lint errors. `npm start` and `npm run migrate` need a real `DATABASE_URL`, so the report must say they are unverified until the Supabase project exists.
- [ ] **Step 4:** Commit `docs(backend): env example, README, admin seed script`.

---

## Roadmap after Phase 1 (separate plans, in this order)

| Phase | Spec files | Backend scope |
| ----- | ---------- | ------------- |
| 2 | 05, 02 | Categories, products, images (Supabase Storage), stock, search/filter/sort, featured and best-selling, admin product CRUD |
| 3 | 12 (addresses/profile) | Profile edit, saved delivery addresses |
| 4 | 06, 04 | Cart, promo codes, shipping methods (J&T, Lalamove, LBC demo rates), checkout transaction with stock locking |
| 5 | 07 | Xendit test-mode invoices, signed idempotent webhooks, payment history |
| 6 | 08, 04 | Order status transitions, shipments and tracking, refund requests, reviews and moderation |
| 7 | 03 | Availability schedules, booking, conflicts, cancel/reschedule, admin approval |
| 8 | 09, 10 | Contact inquiries, FAQ content, chatbot-ready endpoint |
| 9 | 11 | Admin dashboard stats, customer management |

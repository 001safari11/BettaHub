# BettaHub

E-commerce site for live betta fish and supplies. Spec: [input/](input/README.md). Standards: [skills.md](skills.md).

| Folder | What |
| ------ | ---- |
| `frontend/` | React + Vite + Tailwind storefront, customer account and admin pages |
| `backend/` | Express REST API |
| `mock/` | Demo and starter data seeded into an empty database, and the fallback home page testimonials, shown (labelled as samples) until a real buyer leaves a good review ([mock/README.md](mock/README.md)) |
| `input/` | Project requirements, one file per feature |

## Run it locally

Needs Node.js 20 or newer. Copy `backend/.env.example` to `backend/.env` (every setting is optional in development). Then open two terminals.

```powershell
cd backend; npm install; npm run dev
```

```powershell
cd frontend; npm install; npm run dev
```

Open http://localhost:5173. The frontend sends every `/api` request to the backend on port 4000, so both must be running. Demo logins are in [mock/README.md](mock/README.md).

Without `DATABASE_URL`, the backend uses a local Postgres engine (PGlite) in `backend/.data/`: accounts, addresses, products, stock, orders, payments, appointments, booking rules, refund requests, reviews, contact messages, promo codes and product photos survive restarts. Delete that folder to start over from the demo data.

## Checks

```powershell
cd backend; npm test; npm run test:pg; npm run lint
```

`npm test` runs every test on mock data; `npm run test:pg` runs the same tests against a fresh Postgres (PGlite) database each.

```powershell
cd frontend; npm run lint; npm run build
```

## What works now

- Home page, shop with search / filters / sort / pagination, product pages with reviews
- Cart with server-side pricing, stock checks, promo codes and courier fees
- Checkout places a real order (customers must log in): the server re-checks stock and, in one database transaction, takes the stock, numbers the order and saves a copy of each item's name and price. Two servers can never sell the same last fish, and a double submit (even to two servers) creates one order
- Order page with progress, delivery details and cancel (unpaid orders only; stock goes back on sale)
- Online payment through Xendit Payment Sessions: Pay opens checkout, and the order is marked paid only after the server confirms with Xendit. Expired checkouts cancel the order and release stock, and any order still unpaid 24 hours after it was placed is cancelled the same way (hourly check; `UNPAID_ORDER_HOURS` changes the limit, `0` turns it off). Payment history is on the account page
- Without Xendit keys the backend runs **demo payments**: the Pay button opens `/pay/demo/...`, where you can simulate a successful or expired payment
- One login page for customers and admins, signup, role-based redirect. Accounts are stored in Postgres (Supabase, or local PGlite in development)
- Logins last 7 days through an httpOnly refresh cookie; access tokens last 15 minutes and renew on their own. Log out ends the session on the server
- Forgot password: a 6-digit code by email (Brevo), valid 10 minutes, 5 tries, at most 3 codes per 15 minutes. Resetting ends every session of that account. In demo mode the code is shown on the page
- Customer details: edit your name and mobile number, change your password (logs you out everywhere else), and keep up to 5 saved delivery addresses with one default. Checkout fills in the default, lets you pick another saved address, or save the one you typed
- Customer account with order history, tracking numbers, payment history, refund requests and your reviews
- Refund requests from a delivered order (pick items and quantities) or from a paid order the shop cancelled; the status shows on the order
- Product reviews from customers who received the product, once per product, shown as "Verified buyer"; seeded reviews are marked "Sample"
- Appointments (`/appointments`): customers book **order pickup** (for a paid order that has not shipped) or a **care consultation**, pick a day and time in Manila time, and cancel or reschedule up to 12 hours before. Slots respect opening hours, closed dates, a 2-hour minimum notice and per-slot capacity; a full slot cannot be double-booked
- Admin (`/admin`, log in as the demo admin). The overview starts with a **Before you open the shop** checklist (placeholder contact details, no products, products without photos, simulated or test-mode payments, email off) that disappears once everything is set:
  - **Orders:** search and filter, then move orders Processing → Shipped (tracking number required) → Out for delivery → Delivered. Only valid next steps are offered. Cancelling releases stock; cancelling a paid order needs a reason and marks it "Refund due"
  - **Products:** create, edit, upload up to four photos per product (shrunk in the browser, stored in the database; the first is the main photo, and the drawing shows until there is one). Customers see thumbnails under the jar when a lot has more than one, deactivate/reactivate, adjust stock with a reason (logged), manage categories. Products are never deleted, so past orders keep their details
  - **Appointments:** approve, decline (with a reason the customer sees), complete or cancel requests; edit opening hours, closed dates, slot length, capacity and booking rules
  - **Refunds:** approve an amount, reject with a reason, then mark the refund sent with its Xendit reference (the order becomes Refunded or Partly refunded)
  - **Reviews:** hide or restore reviews (the newest real 4★+ reviews are featured on the home page, so hiding one also removes it there); **Inbox:** contact-form messages, reply by email and mark handled
  - **Shipping:** set each courier's fee, delivery time and coverage, turn couriers on or off (at least one stays on), and add a courier tracking link pattern so customers get a "Track with …" button on their order. Fee changes apply to new orders only
  - **Promos:** add promo codes (percent or pesos off, optional minimum subtotal) and edit or switch them off. Codes are never deleted, so past orders keep them; changes apply to new orders only
  - **Store:** edit the shop's name, tagline, email, phone, address, opening hours and Facebook / Instagram / TikTok links (footer, contact page and chat use them), and add, edit or delete FAQ answers. Starter details and answers are marked as placeholders / samples until edited
  - **Customers** with order counts and paid totals; **Payments** across all orders, including any held as "Needs review"
- Link previews: a shared lot link (Facebook, Messenger) shows that lot's name, price, tail, sex, description and photo; the server writes these tags into the page, since previews never run the app
- Search engines: each lot page carries schema.org Product data (price, in stock or sold out, and a star rating from real buyers' reviews only) so Google can show them in results; `/sitemap.xml` lists the public pages and every lot on sale (kept up to date as lots are added or hidden), and `/robots.txt` keeps crawlers out of accounts, checkout and admin. After deploying, add the sitemap in Google Search Console
- About, contact form, FAQ, policies, footer
- Chat on every shop page (and "Start chat" on the Contact page): a demo assistant answers from the FAQ, opening hours, contact details and delivery fees, links to orders, bookings and refunds, and offers to pass anything else to the team as a contact message

## Pending configuration

| Integration | Status |
| ----------- | ------ |
| Supabase database | Not connected: `DATABASE_URL` is empty, so development uses local PGlite. Everything customers and admins create or change is in the database: accounts, sessions, reset codes, saved addresses, store details and FAQ, promo codes, couriers and fees, categories, products and their photos, stock history, orders, payments, appointments and booking rules, refund requests, reviews and contact messages. Still read from `mock/` (fixed content, not edited in the app): testimonials. See "Connecting Supabase" below |
| Xendit payments | Code ready, keys not set: runs in demo mode. See "Turning on Xendit test mode" below |
| Facebook / Google login | Code ready: each button stays hidden until its two keys are set. See "Turning on Facebook login" below |
| Brevo email | Code ready, key not set: demo mode shows the reset code on the page and only logs order emails. Set `BREVO_API_KEY` and `MAIL_FROM` (a sender verified in Brevo) to send real email: password reset codes, and order emails to the customer when an order is paid, shipped (with tracking link), out for delivery, delivered (with a review link for each item) or cancelled by the shop or by an expired payment |
| Courier APIs (J&T, Lalamove, LBC) | Not connected: admins set fees on the Shipping page and add tracking numbers by hand; a tracking link pattern sends customers to the courier's own tracking page |
| Live chat | Demo assistant built in (answers from the shop's FAQ and details; `POST /api/chat`). No live agent or hosted chatbot connected: one can replace `backend/src/chat/assistant.js` behind the same reply shape |
| Business details, photos | Contact details and FAQ start as placeholders: replace them on the admin Store page. Fish are drawn illustrations (photo upload needs Supabase Storage) |

## Connecting Supabase

1. In the Supabase dashboard, open your project, click **Connect** and copy the **Session pooler** connection string.
2. Paste it as `DATABASE_URL=` in `backend/.env`, with your database password in place of `[YOUR-PASSWORD]`. Never commit it or put it in the frontend.
3. Create the tables:

   ```powershell
   cd backend; npm run migrate
   ```

4. Start the backend. It logs `[data] accounts: Postgres at …`. Outside production, an empty `users` table gets the two demo accounts.

Run `npm run migrate` again whenever new files appear in `backend/migrations/`; the backend refuses to start on a database without the tables.

## Creating an admin

Signup always creates customers. To add an admin, stop the backend (the local database allows one process at a time), then:

```powershell
cd backend; npm run create-admin -- --email you@example.com --username shop_admin --name "Your Name"
```

It asks for the password at a hidden prompt. Start the backend again and log in.

## Deploying to Render

The site and its API run as **one** Render web service: the backend serves the built frontend, so pages, `/api` and the login cookie share one address (two separate `onrender.com` services would break staying logged in, because browsers treat them as different sites).

1. Connect Supabase first (above) so you have a `DATABASE_URL`.
2. In Render: **New → Blueprint**, pick this GitHub repository. Render reads [render.yaml](render.yaml).
3. Fill in the values it asks for: `DATABASE_URL` (the session pooler string **without** the `:[YOUR-PASSWORD]` part, e.g. `postgresql://postgres.<ref>@aws-0-<region>.pooler.supabase.com:5432/postgres`) and `PGPASSWORD` (the database password alone, so it never has to be pasted into the middle of a URL); `BREVO_API_KEY` and `MAIL_FROM` (needed for password reset and order emails); `XENDIT_SECRET_KEY` and `XENDIT_WEBHOOK_TOKEN` (optional: left empty, online payment is off and buyers pay by GCash, bank, QR or cash on delivery; production never uses demo payments, since anyone could mark an order paid. A test-mode key charges no real money; see "Turning on Xendit test mode"). `JWT_SECRET` and `OTP_SECRET` are generated for you.
4. Deploy. The build installs both apps and builds the site (`npm run build`); each start applies new migrations, then starts the server (`npm start`). Render checks `/api/health`.

After the first deploy, the live site has no accounts and no products. Create your admin on the Supabase database from your own computer, for this PowerShell window only (your `backend/.env` and local development stay as they are):

```powershell
cd backend; $env:DATABASE_URL = '<the same DATABASE_URL as on Render>'; $env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'Supabase database password')).Password; npm run create-admin -- --email you@example.com --username shop_admin --name "Your Name"
```

It asks for the password at a hidden prompt, then prints which database it wrote to (check it says Postgres, not the local PGlite). The server loads accounts when it starts, so **restart the service in Render** (the service's **Manual Deploy → Restart service**) before logging in. Then log in on the live site and fill in **Store** (your real contact details), **Shipping** (courier fees), **Products** (with photos) and, if you want, **Promos**.

What production does differently: it refuses to start without `DATABASE_URL`, adds no demo accounts or sample data, uses secure cookies, and never shows password reset codes on the page (without Brevo, reset emails are simply not sent and the log says so). `APP_URL` defaults to Render's own address; set it if you add your own domain.

To try the one-address setup locally: build the frontend (`cd frontend; npm run build`), then start the backend with `FRONTEND_DIST=../../frontend/dist` and open the backend's port.

## Backing up the shop's data

`npm run backup` saves every table (orders, customers, products, photos, QR codes, settings) as JSON files in `backups/<date-time>/` at the project root. That folder is in `.gitignore`: it holds customer details and password hashes, so keep it on your computer and never upload it.

To back up the **live** shop, for this PowerShell window only:

```powershell
cd backend; $env:DATABASE_URL = '<the same DATABASE_URL as on Render>'; $env:PGPASSWORD = [Net.NetworkCredential]::new('', (Read-Host -AsSecureString 'Supabase database password')).Password; npm run backup
```

The last line says which database it read: check it says Postgres, not the local PGlite. Without `DATABASE_URL` it backs up your local copy instead (stop the local backend first: the local database allows one process at a time). This is a copy to keep, not a one-click restore.

## Turning on Facebook login

"Continue with Facebook" sits on the login and signup pages and stays hidden until `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET` are both set and `FACEBOOK_LOGIN_PUBLIC` is `true`. Customers are matched to an existing account by email, or a new customer account is made; staff accounts must use their password. If Facebook shares no email, the buyer is asked to log in another way.

**Automatic sign-in for returning customers.** Once someone has clicked "Continue with Facebook" and approved BettaHub, later visits sign them in by themselves: the site loads Facebook's JS SDK, asks Facebook whether this browser's Facebook user already approved the app, and if so sends the token to `POST /api/auth/facebook/token`. The server only trusts it after Facebook's `debug_token` confirms it is valid and was issued to this app. A brand-new visitor still has to click the button once: Facebook never lets a site log someone in silently the first time. It never happens after the customer clicks Log out (until they log in again), in the admin area, or for staff accounts. It needs https, so it can only be tried on the live site, and it doesn't work in browsers that block Facebook's cookies or scripts (some privacy settings and ad blockers). Those customers just click the button.

1. At [developers.facebook.com](https://developers.facebook.com), **My Apps → Create App**, use case **Authenticate and request data from users with Facebook Login**, type **Consumer**.
2. Under **Use cases → Facebook Login → Customize**, make sure the `email` permission is added (`public_profile` is there already).
3. In **Facebook Login → Settings**, add `https://bettahub.onrender.com/api/auth/facebook/callback` to **Valid OAuth Redirect URIs**. For automatic sign-in, also turn on **Login with the JavaScript SDK** and add `https://bettahub.onrender.com` to **Allowed Domains for the JavaScript SDK**. Save. For local testing also add `http://localhost:5173/api/auth/facebook/callback` (Facebook allows `localhost` while the app is in development mode).
4. In **App settings → Basic**, fill in the **Privacy Policy URL** (`https://bettahub.onrender.com/policies/privacy`), the **User data deletion** instructions URL (the same page: it explains how to ask), a category and an app icon, and add `bettahub.onrender.com` to **App domains**. Copy the **App ID** and **App Secret**.
5. In Render, **bettahub → Environment**, add `FACEBOOK_APP_ID` and `FACEBOOK_APP_SECRET`, then save (Render redeploys).
6. Back in Meta, verify the business (Philippines: a DTI business name, as a Sole Proprietorship) and **Publish** the app. Until then only people with a role on the app can log in, so the button stays hidden.
7. In Render, add `FACEBOOK_LOGIN_PUBLIC` = `true` and save. The button appears after the redeploy.

Google login works the same way with `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and the redirect URI `https://bettahub.onrender.com/api/auth/google/callback` (see `backend/.env.example`).

## Turning on Xendit test mode

1. In the Xendit Dashboard, switch to **Test mode** and create a secret API key with write access to payments. Live keys (`xnd_production_…`) are refused outside production.
2. In **Settings → Webhooks**, copy the verification token, and set the Payment Session webhook URL to `https://<your-backend>/api/payments/xendit/webhook`. Xendit can't reach `localhost`, so use your Render URL or a tunnel.
3. Put both in `backend/.env` (never in the frontend or the repo):

   ```
   XENDIT_SECRET_KEY=xnd_development_...
   XENDIT_WEBHOOK_TOKEN=...
   ```

4. Restart the backend. It logs `[payments] Xendit test mode`.

Even without a webhook, the order page asks the server to check the payment with Xendit when the buyer comes back. Xendit only redirects buyers back to HTTPS addresses, so on `http://localhost` the buyer returns to the order page by hand.

How payments are trusted: the amount always comes from the server's order total. A webhook only tells the server to look, and the server then asks Xendit's API for the session status and amount before marking an order paid. Repeated webhooks change nothing, and a mismatched amount is held as "Needs review".

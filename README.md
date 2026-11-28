# BettaHub

E-commerce site for live betta fish and supplies. Spec: [input/](input/README.md). Standards: [skills.md](skills.md).

| Folder | What |
| ------ | ---- |
| `frontend/` | React + Vite + Tailwind storefront, customer account and admin pages |
| `backend/` | Express REST API |
| `mock/` | JSON mock data the API serves until Supabase is set up ([mock/README.md](mock/README.md)) |
| `input/` | Project requirements, one file per feature |

## Run it locally

Needs Node.js 20 or newer. Open two terminals.

```powershell
cd backend; npm install; npm run dev
```

```powershell
cd frontend; npm install; npm run dev
```

Open http://localhost:5173. The frontend sends every `/api` request to the backend on port 4000, so both must be running. Demo logins are in [mock/README.md](mock/README.md).

## Checks

```powershell
cd backend; npm test; npm run lint
```

```powershell
cd frontend; npm run lint; npm run build
```

## What works now

- Home page, shop with search / filters / sort / pagination, product pages with reviews
- Cart with server-side pricing, stock checks, promo codes and courier fees
- Checkout places a real order (customers must log in): the server re-checks stock, reduces it, saves a copy of each item's name and price, and ignores duplicate submits
- Order page with progress, delivery details and cancel (unpaid orders only; stock goes back on sale)
- One login page for customers and admins, signup, role-based redirect
- Customer account with order history and tracking numbers; admin overview with low stock and recent orders
- About, contact form, FAQ, policies, footer

## Pending configuration

| Integration | Status |
| ----------- | ------ |
| Supabase database | Not set up: data comes from `mock/`, and signups and messages reset when the backend restarts |
| Xendit payments | Not connected: orders stay "Unpaid" and the Pay button is disabled. Unpaid orders hold their stock until cancelled |
| Brevo OTP email | Not connected: password reset shows a notice and sends nothing |
| Courier APIs (J&T, Lalamove, LBC) | Demo fees only, no live tracking |
| Live chat | Interface placeholder only |
| Business details, photos | Placeholders in `mock/store-info.json`; fish are drawn illustrations |

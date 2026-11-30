# Mock data

BettaHub has no database yet. The backend loads these JSON files at startup and serves them through the REST API (`backend/`). The frontend never imports them directly: it always goes through the API, so swapping in Supabase later only changes the backend.

| File | What it holds | Becomes (Supabase) |
| ---- | ------------- | ------------------ |
| `categories.json` | Product categories | `categories` |
| `products.json` | Fish and supply listings, stock, prices (₱) | `products`, `product_images`, `inventory` |
| `reviews.json` | Product reviews (`status`: approved / hidden) | `reviews` |
| `testimonials.json` | Homepage testimonials, shown only until a real buyer leaves a 4★+ review | (none: real reviews replace them) |
| `shipping-methods.json` | J&T Express, Lalamove, LBC with demo fees | `shipping_methods` |
| `promo-codes.json` | Discount codes | `promo_codes` |
| `faqs.json` | FAQ entries | content table |
| `store-info.json` | Business contact details and social links | settings |
| `users.json` | Demo accounts (bcrypt-hashed passwords) | `profiles` + auth |
| `orders.json` | Sample orders with item snapshots | `orders`, `order_items` |
| `payments.json` | Payment records for the sample orders | `payments` |
| `appointments.json` | One sample past appointment | `appointments` |
| `refund-requests.json` | Refund requests (starts empty) | `refund_requests`, `refund_request_items` |
| `appointment-settings.json` | Appointment types, opening hours, closed dates, booking rules | `appointment_types`, `opening_hours`, `closed_dates` |

## Rules

- **Everything here is sample content.** Products, reviews and testimonials are not real customers or real fish. The UI labels them as samples.
- **Store info is placeholder.** Replace name, email, phone, address and social links in `store-info.json` with the real ones.
- **Writes are in memory.** Signups, new orders, stock changes, contact messages and other changes made through the API last until the backend restarts. These files are never modified by the server.
- **Order numbers** continue from the highest number in `orders.json` (BH-1003 is the first new one).
- **Prices are whole pesos.** The backend computes subtotals, discounts, shipping and totals; the frontend only displays them.

## Demo accounts

| Role | Email | Username | Password |
| ---- | ----- | -------- | -------- |
| Customer | customer@bettahub.test | demo_customer | `Customer123!` |
| Admin | admin@bettahub.test | demo_admin | `Admin123!` |

These are test credentials for local development only. Remove `users.json` before going live.

# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React + Vite + Tailwind CSS + React Router + Axios + Lucide React (frontend); Node.js + Express REST API (backend). Database (Supabase Postgres) is not set up yet: the backend serves data from JSON files in `mock/` until it is. Source: [skills.md](skills.md) §6.

## Users

- **Beginner hobbyists**: first-time betta keepers. They need to know what to buy (fish, tank, food, conditioner) and how to keep the fish alive.
- **Serious collectors**: buy specific strains, tail types and colors; judge a fish by its photos and details.
- **Breeders / resellers**: buy pairs or several fish; care about stock counts and shipping.
- **Admins**: shop staff managing listings, stock, orders, payments, shipping, appointments, refunds, reviews and inquiries.

## Product Purpose

An online shop for live betta fish and betta supplies in the Philippines. Customers browse, order, pay online (Xendit), choose a courier (J&T Express, Lalamove, LBC), track delivery, book appointments, and contact support. Full spec: [input/](input/README.md).

## Positioning

A shop specialised in bettas, selling live fish alongside the supplies to keep them, with care consultation from the sellers.

## Operating Context

- Prices in Philippine pesos (₱).
- Live fish ship by courier; Lalamove is same-day local delivery.
- Appointments are for **order pickup** at the shop and **care consultation** (tank setup, illness, breeding).
- One login page for customers and admins; role decides where they land.

## Capabilities and Constraints

- Third-party integrations (Brevo OTP, Xendit, courier APIs) run in demo/test mode and must be labeled as such in the UI.
- No database yet: all data comes from `mock/` through the backend API. Writes are kept in server memory and reset on restart.
- Business name, address, phone, email and social accounts: **not decided** — use clearly marked placeholders.

## Evidence on Hand

- No logo, product photos, real reviews, real customer counts or press yet.
- Sample products and testimonials are placeholders and must be labeled as sample content; never present invented reviews as real customers.

## Product Principles

1. Show the fish honestly: photos, strain, tail type, color, sex, age and stock come before decoration.
2. Make live-fish buying feel safe: clear shipping options, fees, and what happens if a fish arrives dead (refund policy) before checkout.
3. Teach beginners without slowing down collectors.
4. Prices, stock, fees and totals are always visible and computed by the server.
5. Admin screens are for fast, accurate work, not show.

## Accessibility & Inclusion

Follow [skills.md](skills.md) §4: keyboard navigation, visible focus, semantic HTML, WCAG AA contrast, status never shown by color alone.

# BettaHub --- Development Skills and Engineering Standards

This file is the single source of truth for design, UX, and engineering
workflow standards for BettaHub. Read it before planning or implementing
any feature. Do not repeatedly paste these standards into individual
prompts or duplicate them across project documentation.

## 1. Project identity

-   Product name: **BettaHub**
-   Product type: E-commerce platform for betta fish and related
    products.
-   Primary experience: customers discover products, view detailed
    listings, place orders, pay, choose delivery, track orders, book
    appointments where applicable, and contact support.
-   Admin experience: administrators manage listings, stock, orders,
    payments, shipping, appointments, customer requests, and reviews.
-   Keep the visual identity consistent across the storefront, customer
    account, and admin dashboard.

## 2. Required skill workflow --- use once, consistently

Before implementation, inspect the available agent skills and use the
following skills if they are installed and accessible:

1.  **Impeccable** --- use for visual polish, design quality,
    typography, spacing, color, component consistency, and avoiding
    generic AI-looking interfaces.
2.  **Superpowers** --- use for disciplined software-engineering
    workflow: clarify requirements, plan before coding, break work into
    testable tasks, implement incrementally, debug systematically, and
    verify outcomes.
3.  **UI/UX Design** --- use for user flows, information architecture,
    accessibility, responsive behavior, interaction design, and
    usability.

### Skill-use rules

-   Read and apply each relevant skill at the start of the project, then
    treat this file as the shared standard for all subsequent phases.
-   Do not repeatedly re-run or restate the same skill instructions for
    every feature.
-   For a new feature, apply only the relevant parts of these standards
    and any skill-specific guidance that materially affects that
    feature.
-   If a named skill is unavailable, do not claim it was used. State
    that it is unavailable and follow the standards in this file
    instead.
-   Do not invent skill commands, files, APIs, or capabilities. Inspect
    the actual environment and follow the installed skill's own
    instructions.
-   Keep project-specific requirements in the project specification;
    keep reusable design and engineering practices here.

## 3. Design and visual quality standards

-   Create a distinctive, trustworthy, modern e-commerce experience
    appropriate for a betta fish marketplace.
-   Use a consistent design system: color tokens, typography scale,
    spacing scale, radii, shadows, borders, and component states.
-   Use product photography as a major visual element. Give product
    images consistent aspect ratios and predictable cropping.
-   Use clear visual hierarchy and concise content. Avoid overcrowded
    layouts, excessive gradients, unnecessary glassmorphism, random
    animations, and generic dashboard templates.
-   Use meaningful empty states, loading states, error states, success
    feedback, and confirmation dialogs.
-   Make navigation predictable and ensure primary actions are visually
    clear.
-   Keep storefront and dashboard visually related while allowing each
    to serve its own task.
-   Use responsive layouts for mobile, tablet, and desktop. Do not
    merely shrink desktop layouts.
-   Prefer reusable components and design tokens over one-off styling.

## 4. UX and accessibility standards

-   Design around real customer and administrator tasks.
-   Minimize unnecessary steps in signup, browsing, cart, checkout,
    appointment booking, and support flows.
-   Provide clear labels, helpful validation messages, and actionable
    error recovery.
-   Ensure keyboard navigation, visible focus states, semantic HTML,
    sufficient color contrast, and accessible form controls.
-   Do not communicate status using color alone; include text labels or
    icons with accessible names.
-   Confirm destructive or financially significant actions.
-   Preserve user-entered form data when recoverable errors occur.
-   Make prices, stock availability, shipping fees, order totals, and
    payment states easy to understand.
-   Make admin tables searchable, filterable, sortable where useful, and
    usable on smaller screens.

## 5. Engineering workflow

-   Work in small, verifiable phases. Do not generate the entire
    application in one pass.
-   Inspect the existing repository before changing files. Preserve
    working code and established conventions.
-   Before coding a feature, identify its user flow, API contract, data
    model, authorization rules, validation, and failure states.
-   Implement complete vertical slices: UI, API, database, permissions,
    and tests.
-   Keep frontend, backend, database migrations, and shared
    documentation organized.
-   Use clear naming, small modules, reusable services, and consistent
    error handling.
-   Avoid duplicated business logic. Put authoritative business rules on
    the backend.
-   Never trust client-submitted prices, roles, payment status, stock
    counts, or ownership.
-   Add tests for critical business logic and authorization boundaries.
-   Run linting, type checks if configured, tests, and production builds
    after meaningful changes.
-   Report what was implemented, what was tested, any failures, and any
    remaining manual configuration.
-   Do not mark a feature complete unless its main success path and
    important failure paths have been verified.

## 6. BettaHub technology constraints

Use the project-selected stack unless a documented technical reason
requires a change:

-   Frontend: React, Vite, Tailwind CSS, React Router, Axios, and Lucide
    React.
-   Backend: Node.js and Express.js with REST APIs.
-   Database: Supabase PostgreSQL.
-   File storage: Supabase Storage.
-   Email and OTP delivery: Brevo, called from the backend.
-   Payment: Xendit test mode initially, with server-side webhook
    verification.
-   Hosting: Render for frontend and backend; Supabase for database and
    storage.
-   Source control: Git and GitHub.

Keep secrets in environment variables. Never expose Supabase
service-role keys, database passwords, Brevo API keys, Xendit secret
keys, or signing secrets in browser code or the repository.

## 7. Database design and normalization

Design the relational database using **Third Normal Form (3NF)** as the
default target, while applying 1NF and 2NF principles. Use a higher or
lower level only when a specific, documented requirement justifies it.

### Normalization rules

-   **1NF:** Each column contains one atomic value; do not store
    repeating groups or comma-separated lists of related values.
-   **2NF:** Every non-key attribute depends on the whole candidate key;
    avoid partial dependencies in tables with composite keys.
-   **3NF:** Non-key attributes depend on the key, the whole key, and
    nothing but the key; avoid transitive dependencies.
-   Use primary keys, foreign keys, unique constraints, check
    constraints, and appropriate indexes.
-   Model many-to-many relationships with junction tables.
-   Store order line items separately from orders.
-   Store product categories, shipping providers, payment records,
    appointment records, and review records in appropriate related
    tables.
-   Use PostgreSQL `NUMERIC` for monetary values, not floating-point
    types.
-   Use `TIMESTAMPTZ` for timestamps and store a consistent timezone
    strategy.
-   Use explicit status values, preferably PostgreSQL enums or
    constrained text values, with documented allowed transitions.
-   Use transactions for checkout, stock reservation/decrement, and
    other multi-table operations.
-   Prevent overselling using safe transactional updates or row-level
    locking where needed.
-   Preserve historical order information. Order items should retain the
    product name, SKU, and unit price as purchased, even if the product
    listing changes later. Treat these as intentional historical
    snapshots, not accidental denormalization.
-   Do not duplicate calculated totals unless there is a documented
    performance or audit reason. If totals are stored for order
    snapshots, calculate and validate them on the backend.
-   Do not store derived values such as age or arbitrary totals when
    they can be reliably calculated, unless there is a clear reason.
-   Add `created_at` and `updated_at` where useful; use consistent
    deletion and archival policies.
-   Document every intentional denormalization and its consistency
    strategy.

### Suggested logical entities

Create and refine the schema based on actual feature requirements.
Likely entities include:

-   `profiles` and role/permission mapping
-   `products`, `categories`, and product-category junctions if products
    can have multiple categories
-   `product_images`
-   `inventory` or stock movement records
-   `carts` and `cart_items`
-   `orders` and `order_items`
-   `payments`
-   `shipping_methods`, `shipments`, and tracking events
-   `appointments` and availability schedules
-   `reviews`
-   `refund_requests`
-   `contact_messages`
-   `notifications`
-   OTP records only if OTP state must be stored by the application

Avoid creating separate tables merely to increase table count. Each
table must represent a clear entity or relationship.

### Authentication and authorization data

-   Decide and document whether Supabase Auth or application-managed
    authentication is authoritative. Do not create two competing user
    identity systems.
-   If using Supabase Auth, reference its user UUID from application
    profile tables.
-   Keep role assignment controlled by trusted backend/admin processes;
    never allow a customer to promote their own role.
-   Apply least-privilege access and Row Level Security policies where
    appropriate.
-   Keep service-role credentials server-side only.

## 8. Security, privacy, and integrations

-   Hash passwords using a modern password-hashing algorithm if the
    application manages passwords itself.
-   Generate OTPs securely, store only a hash where applicable, enforce
    expiry, rate limits, and attempt limits, and never log OTP values.
-   Use secure session/token handling and short-lived access credentials
    where appropriate.
-   Validate and sanitize all input on the backend.
-   Use parameterized database queries or a safe query builder.
-   Verify Xendit webhook signatures and confirm payment status
    server-side before marking an order paid.
-   Make webhook handling idempotent so repeated events do not duplicate
    payments or order updates.
-   Never trust a frontend success redirect as proof of payment.
-   Restrict uploaded file types and sizes; validate uploads on the
    server where applicable.
-   Apply CORS allowlists, rate limiting, secure headers, and HTTPS.
-   Avoid exposing personal information in logs or API responses.
-   Provide clear privacy, retention, and account-access rules.

## 9. Responsive implementation and quality assurance

Test the main user journeys on mobile, tablet, and desktop:

-   Signup, email verification, login, logout, and password reset.
-   Product browsing, search, filtering, and product detail.
-   Add to cart, quantity updates, checkout, and order creation.
-   Payment pending, successful, failed, and duplicate webhook
    scenarios.
-   Stock updates and prevention of overselling.
-   Appointment booking, conflicts, cancellation, and rescheduling.
-   Order tracking and shipping status updates.
-   Review submission and refund requests.
-   Admin access restrictions and customer data isolation.

Check loading, empty, error, success, and offline/network failure
states. Verify that protected pages and API endpoints enforce
authorization on the server, not only in the UI.

## 10. Definition of done

A feature is complete only when:

-   The user flow is implemented.
-   Frontend and backend are connected.
-   Database schema and migrations are included where needed.
-   Authorization and validation are enforced server-side.
-   Loading, success, empty, and error states are handled.
-   Critical tests pass.
-   The application builds successfully.
-   Documentation and environment-variable examples are updated.
-   Any unavailable third-party integration is clearly labeled as demo
    or pending configuration.

This file is the shared standard for all BettaHub development phases.
Refer to it rather than copying the same skill, design, UX, and
engineering instructions into every feature prompt.

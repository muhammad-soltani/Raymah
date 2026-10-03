# Architecture & Roadmap

> **Status (Oct 2026): all phases 1–8 are built.** This document is the approved plan. The as-built details live in the code and in [deployment.md](deployment.md), [security.md](security.md) and [api.md](api.md).

> Approved Phase 0 discovery document. Later decisions: domain **raymah.ir**; Contact page uses a form saved to the DB with an admin inbox (Phase 5).


## Context
`RFP.md` describes a reusable Persian/RTL e-commerce platform. Raymah, a handmade fabric-goods brand, is the first store. The RFP says to start with **Phase 0 (Discovery)**: architecture, schema, API, auth, payment, SMS, SEO, design system, Docker and a roadmap. Approval comes before building.

The repo today is a bare Nuxt 4 starter:
- `nuxt.config.ts` has only compatibility settings.
- `app/layouts/default.vue` renders `LayoutHeader` / `LayoutFooter` (placeholder text).
- `app/pages/index/index.vue` is a test page.
- `pnpm` is used and the dev port is 8200.
- There is no DB, server, CSS or Docker yet.

**Decisions confirmed with the user:**
- **One Nuxt app** with its own server API, plus **one `docker-compose.yml`** that runs the app and PostgreSQL. A new store = same code + its own deploy/DB + its own config/assets.
- **Login = phone + OTP**. A password is optional; forgot password = OTP reset.
- **Product variants are in v1** (e.g. one bag in several colors/sizes, each with its own stock/price).
- **Guest checkout, shipping rules and coupons are not in v1.** Login is required at checkout. Shipping is a flat fee from Settings (0 = free).
- First real providers: **Zarinpal** (payment) and **Kavenegar** (SMS). Each also gets a fake/console provider for development.

---

## 1. Architecture
```
Browser ──SSR/HTML──▶ Nuxt 4 (app/)  ──$fetch──▶  Nitro server (server/api/v1/*)
                                                      │ thin handlers (validate → call service → respond)
                                                      ▼
                                              server/services/*  (business logic, no HTTP)
                                                      │
                     ┌────────────────┬───────────────┼───────────────┐
                     ▼                ▼               ▼               ▼
               Drizzle ORM      PaymentGateway    SmsProvider     StorageDriver
               (PostgreSQL)     (zarinpal|fake)   (kavenegar|console) (local volume)
```
- **Store config** = defaults in `store.config.ts` + secrets in env, overridden by the `settings` table, which admin edits in Settings. It is loaded server-side once, cached, and exposed to the app through `useStore()`. Core code never says "Raymah".
- Shared code (Zod schemas, types, permission keys, order state machine) lives in `shared/`. Client and server both use it.

## 2. Tech choices (minimal dependencies)
| Need | Choice |
|---|---|
| ORM + migrations | **Drizzle ORM + drizzle-kit** (light, TS-first, SQL-like) |
| Validation | **Zod** (shared client/server) |
| Sessions | DB-backed sessions + httpOnly secure cookie (revocable, "log out other devices") |
| Password hash | `@node-rs/argon2` (no native build issues in Docker) |
| Styling | **Tailwind CSS v4**, wired to CSS-variable design tokens; RTL via logical utilities (`ms-`, `pe-`, `start-`) |
| Font | Vazirmatn, self-hosted (`@nuxt/fonts`) |
| Theme | `@nuxtjs/color-mode` (light/dark, persisted, no flash) |
| Images | `sharp` at upload (WebP sizes: thumb/card/large) + `@nuxt/image` for `srcset`/lazy loading |
| SEO | `useSeoMeta`, `@nuxtjs/sitemap`, `nuxt-schema-org`, custom robots handling |
| Dates | `Intl.DateTimeFormat('fa-IR-u-ca-persian')` (Jalali, no library) |
| Tests | Vitest (+ `@nuxt/test-utils` for API tests against a test DB) |
| Money | Integer **Rial** in the DB, shown as Toman (matches Zarinpal) |

## 3. Folder structure
```
app/
  assets/css/        tokens.css (light/dark vars), base.css
  components/ui/     Button, Input, Select, Modal, Toast, DataTable, Pagination, EmptyState, LoadingState, ErrorState
  components/layout/ Header, Footer, ThemeToggle (existing header/footer reused)
  components/product/ ProductCard, ProductGallery, ProductPrice, ProductFilters, VariantPicker
  components/admin/  AdminSidebar, forms…
  composables/       useStore, useAuth, useCart, useApi
  layouts/           default, account, admin, auth
  middleware/        auth.ts, admin.ts (permission check)
  pages/             index, about, contact, products/[...slug], blog/…, cart, checkout, payment/result,
                     auth/(login|register|forgot), account/…, admin/…
server/
  api/v1/            auth, users, products, categories, cart, orders, payments, reviews, blog, media, reports, settings
  api/v1/admin/      admin-only endpoints
  db/schema/*.ts     Drizzle tables;  db/migrations/;  db/seed.ts
  services/          auth, otp, catalog, cart, order, payment, review, blog, media, report, settings
  providers/payment/ PaymentGateway.ts, zarinpal.ts, fake.ts
  providers/sms/     SmsProvider.ts, kavenegar.ts, console.ts
  providers/storage/ StorageDriver.ts, local.ts
  middleware/        security headers, session loading
  utils/             apiResponse, AppError, requireAuth/requirePermission, rateLimit
shared/              zod schemas, types, permissions.ts, orderStateMachine.ts
store.config.ts      Raymah defaults (name, colors, social, SEO)
docker/ Dockerfile, docker-compose.yml, .env.example, docs/
```

## 4. Database schema (PostgreSQL via Drizzle)
- **Auth:** `users` (phone unique, phone_verified_at, password_hash null, name, email, status), `sessions`, `otp_codes` (phone, code_hash, purpose, expires_at, attempts, consumed_at), `roles`, `permissions`, `role_permissions`, `user_roles`, `addresses`.
- **Catalog:**
  - `categories`: self-referencing parent_id for the tree, sort_order, is_published, image_id, seo fields.
  - `products`: name, slug, short_description, description, status draft/published/archived, category_id, seo fields, timestamps.
  - `tags` and `product_tags`.
  - `attributes`: e.g. color, size, material. `attribute_values` holds each value.
  - `product_attribute_values`: descriptive and filterable attributes.
  - `product_variants`: sku, price, discount_price, stock, is_default, sort_order. **Every product has ≥1 variant**, so cart and orders always reference a variant.
  - `variant_attribute_values`: which values define each variant.
  - `product_images`: media_id, alt, sort_order, is_primary, optional variant_id.
  - A Postgres full-text/trigram index on name, short description and tags powers search.
- **Commerce:**
  - `carts` (user_id) and `cart_items` (variant_id, qty).
  - `orders`: number, user_id, status, payment_status, subtotal, shipping, total, and a snapshotted address as JSONB.
  - `order_items`: variant_id null-safe, product/variant name snapshot, unit price snapshot, qty.
  - `order_status_history`.
  - `payments`: order_id, provider, amount, authority, ref_id, status, raw_response, verified_at.
- **Content:** `reviews` (product_id, user_id, rating 1–5, text, status pending/approved/rejected), `blog_posts`, `blog_categories`, `blog_post_tags`, `media` (stored name, mime, size, width/height, variants JSON, alt, uploaded_by), `settings` (key, JSON value).

## 5. API
- Base path `/api/v1/...`. Admin endpoints live under `/api/v1/admin/...` and every one checks permissions.
- Success responses: `{ data, meta? }`. Pagination goes in `meta` as `{ page, perPage, total }`.
- Error responses: `{ error: { code: 'VALIDATION_ERROR' | 'UNAUTHORIZED' | 'FORBIDDEN' | 'NOT_FOUND' | 'OUT_OF_STOCK' | 'PAYMENT_FAILED' …, message (fa), fields? } }`. One `AppError` class plus a global error handler. Stack traces are never returned.
- Handlers stay thin: parse with Zod → call a service → wrap the response. Services are tested directly.

## 6. Authentication
- **Flow:** enter phone → `POST /auth/otp/request` → `POST /auth/otp/verify`. Verify creates the user if new, marks the phone verified and starts a session. An optional password login is also available. Forgot password works by OTP, then setting a new password.
- **OTP rules:**
  - 5-digit code from `crypto.randomInt`, stored hashed, valid for 2 minutes.
  - At most 5 verify attempts per code.
  - Resends need a 60s cooldown, with a cap per phone per hour and per IP per hour. Limits are tracked in the DB, so they survive restarts.
- **Sessions:** a random token goes in an httpOnly, Secure, SameSite=Lax cookie. Only its hash is stored in `sessions`. Sessions use sliding expiry, can be revoked, and the token rotates on login. State-changing requests also check Origin as CSRF protection.

## 7. Authorization
- Permission keys live in `shared/permissions.ts` (e.g. `product.manage`, `order.manage`, `review.moderate`, `report.view`, `settings.manage`, `user.manage`).
- Roles are DB rows linked to permissions. The seed creates `User` and `Admin` (Admin gets all permissions). Future roles such as ProductManager are just new rows, with no code change.
- Server: `requirePermission(event, 'product.manage')`. Client: the admin route middleware and `can()` hide UI only. The server always enforces.
- Ownership checks: any query for a user's order, address or review is scoped by `user_id`.

## 8. Payment (Zarinpal)
- **Interface:** `PaymentGateway { createPayment({amount, orderId, callbackUrl}) → {authority, redirectUrl}; verify({authority, amount}) → {success, refId, raw} }`.
- **Flow:** checkout runs in one DB transaction:
  1. Re-validate each variant's stock and price.
  2. Snapshot the items and create the order as `Pending`.
  3. Reserve stock: decrement it, with a `CHECK stock >= 0` constraint.
  4. Create the `payment` row and redirect to the gateway.

  The `/payments/callback` handler verifies server-side. It is idempotent: a payment already verified is not re-applied. On success the payment becomes `paid` and the order `Paid`. On failure the order becomes `Failed` and the stock is released. A scheduled task releases unpaid orders after N minutes.
- Zarinpal sandbox and `fake` gateways are chosen by env (`PAYMENT_PROVIDER`). Credentials come only from env.

## 9. SMS (Kavenegar)
`SmsProvider { sendOtp(phone, code); sendMessage(phone, text) }`. Kavenegar implements it with its verify/lookup template. A `console` provider logs codes during development. The provider is selected by `SMS_PROVIDER`. Order notifications reuse `sendMessage`.

## 10. Order state machine (`shared/orderStateMachine.ts`)
`Pending→Paid|Cancelled|Failed`, `Paid→Processing|Cancelled`, `Processing→Preparing`, `Preparing→Shipped`, `Shipped→Completed`. Invalid transitions throw an error. Every change writes to `order_status_history`.

## 11. SEO
- SSR on every public page.
- A `useSeoPage()` helper sets title/description/canonical/OG from page data, with defaults from store config.
- Schema.org markup: Organization + WebSite (with SearchAction) everywhere, Product with Offers and AggregateRating from approved reviews, BreadcrumbList, and Article.
- URLs:
  - Products: `/products/{slug}`.
  - Categories: `/products/category/{slug}`, which avoids slug clashes with products.
  - Blog: `/blog/{slug}`.
- Filter and sort query params get `noindex` and a canonical pointing to the clean category URL. Pagination keeps `?page=` self-canonical.
- A dynamic sitemap covers products, categories and posts. `robots.txt` blocks `/admin`, `/account`, `/cart`, `/checkout` and `/api`.
- Images: alt text is required in admin, plus responsive `srcset`.

## 12. Design system / UI
- Tokens are CSS variables in `tokens.css`: color roles (bg, surface, text, muted, primary, accent, border, success/warn/danger), radius, spacing, shadow and type scale. Each has a light and a dark set.
- The store's primary, secondary and accent colors come from settings and are injected into `:root` at SSR, so rebranding needs no rebuild.
- Visual direction is warm, minimal and handmade: soft neutral backgrounds, one fabric-like accent colour, generous whitespace and large product photography. The final palette and logo get approval in Phase 1.
- Components are listed in §3. Every async page has loading/empty/error states. Mobile-first layout, keyboard focus states and accessible dialogs.

## 13. Docker
- **`Dockerfile`:** multi-stage build (deps → build → runtime `node:22-alpine` running `.output/server/index.mjs`) as a non-root user.
- **`docker-compose.yml`:**
  - `db`: postgres:17-alpine with a named volume and a healthcheck.
  - `app`: depends on a healthy db, runs migrations at startup, and mounts an `uploads` volume.
- `docker compose up -d` brings up everything.
- `docker-compose.dev.yml` override (optional): DB only, so you run `pnpm dev` locally.
- `.env.example` lists `DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `PAYMENT_PROVIDER`, `ZARINPAL_MERCHANT_ID`, `ZARINPAL_SANDBOX`, `SMS_PROVIDER`, `KAVENEGAR_API_KEY`, `KAVENEGAR_OTP_TEMPLATE`, and `UPLOAD_DIR`.
- Backups: documented `pg_dump` cron plus the uploads volume.

---

## 14. Implementation roadmap (one phase at a time, each reviewed before the next)
| Phase | Deliverables |
|---|---|
| **1 Foundation** | Deps; `nuxt.config.ts` (lang `fa-IR`, `dir=rtl`, modules); Drizzle and first migration; Docker, compose and `.env.example`; tokens and theme toggle; Vazirmatn; base UI kit; header/footer/layouts built out from the existing `app/components/layout/*`; store config plus `useStore()`; API response and error utilities |
| **2 Auth** | users, sessions, OTP, roles and permissions tables; SMS abstraction plus console and Kavenegar providers; login/register/forgot pages; account profile and addresses; auth and admin middleware; seeded admin user |
| **3 Catalog** | categories, products, variants, attributes, tags and images; media upload (validates MIME, magic bytes, size and extension; random filenames; sharp resizing); shop listing with search, filter and sort; product detail and variant picker; admin CRUD for products, categories and media |
| **4 Commerce** | cart (server-side, re-validated against stock and price); checkout; orders with snapshots; state machine; payment abstraction plus fake and Zarinpal providers; callback and verify; result page; user order history; admin order management |
| **5 Content** | reviews and moderation; blog with categories and tags; About and Contact pages, editable in Settings |
| **6 Admin** | dashboard (cheap aggregate queries); reports with date ranges (Today / 7d / 30d / month / custom, Jalali); user management; roles UI; settings and branding UI |
| **7 SEO & perf** | meta, schema.org, sitemap, robots, canonicals; image tuning; bundle audit; Lighthouse/CWV pass |
| **8 Production** | security headers and rate limits review; logging; production compose; docs (README, setup, migrations, API, architecture); test coverage of critical logic; final QA |

## 15. Verification (per phase)
- `pnpm typecheck`, `pnpm lint` and `pnpm test` (Vitest) pass.
- Unit tests cover the auth/OTP limits, permission checks, cart re-validation, stock reservation, order transitions, payment verify idempotency and review moderation. Integration tests run the API against a Postgres test container.
- `docker compose up -d` comes up from scratch and the migrations and seed run. Visit `http://localhost:8200`.
- Manual run of the main flow: OTP login (console SMS) → browse/filter → add variant → checkout → fake gateway success and failure → order visible in account and admin.
- Phase 7: Lighthouse mobile ≥90 performance/SEO, plus a check of rich results for Product, Article and Breadcrumb.

## 16. Resolved questions
- Logo: provided (`public/logo.jpg`). The palette is derived from it: dusty rose `#a85d68`, mauve `#7a5560`, blush `#f4d9dc`.
- Contact page: a form saved to the DB, with an admin inbox (Phase 5).
- Domain: `raymah.ir`, used for canonicals and the sitemap.

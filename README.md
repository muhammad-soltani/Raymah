# Raymah (رایماه)

A Persian (RTL) online shop for handmade products, built as a reusable e-commerce platform: Raymah is the first store, and another store can run on the same code with its own settings, branding and data.

**Features:** catalog with product variants, search and filters; cart and checkout with Zarinpal, SnappPay, TorobPay, DigiPay and card-to-card payment (switchable in admin); customer accounts with SMS login; reviews, blog and pages; contact inbox; admin panel with dashboard, reports, users, roles and settings. The site is SEO-ready (sitemap, structured data) and runs in Docker.

| Document | What's in it |
|---|---|
| [docs/deployment.md](docs/deployment.md) | Putting the shop online at https://raymah.ir, backups, updates |
| [docs/security.md](docs/security.md) | Security measures and the operator checklist |
| [docs/api.md](docs/api.md) | Every API endpoint with its access level (generated: `pnpm docs:api`) |
| [docs/architecture.md](docs/architecture.md) | Architecture, data model and the phase plan |
| [RFP.md](RFP.md) | Original requirements |

## Stack

Nuxt 4 (SSR + Nitro server API) · TypeScript · PostgreSQL 17 · Drizzle ORM · Zod · Tailwind CSS v4 · Docker Compose

## Quick start (Docker, everything)

```bash
cp .env.example .env        # then set POSTGRES_PASSWORD, NUXT_DATABASE_URL and NUXT_AUTH_SECRET
docker compose up -d --build
```

The site runs at http://localhost:8200. Migrations run automatically when the app starts.

## Local development

Requires Node 22+ and pnpm 11.

```bash
pnpm install
docker compose up -d db     # start only PostgreSQL
pnpm dev                    # http://localhost:8200
```

`pnpm dev` reads `NUXT_DATABASE_URL` from `.env` and applies pending migrations on start.

| Command | Purpose |
|---|---|
| `pnpm dev` | Dev server on port 8200 |
| `pnpm build` / `pnpm preview` | Production build / preview it |
| `pnpm typecheck` | Type-check app and server |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm db:generate --name <name>` | Create a migration after changing `server/db/schema/*` |
| `pnpm db:migrate` | Apply migrations manually |
| `pnpm db:studio` | Browse the database |
| `pnpm demo:load` / `pnpm demo:remove` | Add / remove demo products and blog posts |
| `pnpm docs:api` | Regenerate `docs/api.md` from the route files |
| `pnpm icons` | Rebuild the favicon and home-screen icons from `public/logo.jpg` |
| `pnpm backup` | Back up the database and images to `backups/` (see docs/deployment.md) |

## Authentication & admin access

- Customers sign in with their mobile number and a 5-digit SMS code. The first sign-in creates the account. Setting a password is optional (Account → Security).
- **First admin:** set `NUXT_ADMIN_PHONE=09xxxxxxxxx` in `.env` and restart. On startup that number gets the `admin` role. Sign in with it and open `/admin`.
- Roles and permissions: permission keys live in `shared/utils/permissions.ts` and are synced to the DB on startup. `admin` always has every permission.
- **SMS:** `NUXT_SMS_PROVIDER=console` prints codes to the server log (`docker compose logs -f app`). For real SMS use `melipayamak`, where every message (login code, order paid/shipped/cancelled, card transfer rejected) is an approved pattern with its code in `.env`, or `kavenegar`. The texts are in `shared/utils/sms-templates.ts`. Setup steps are in docs/deployment.md.
- OTP rules: codes expire after 2 minutes, allow 5 attempts, and can be resent after 60 seconds. Limits are 5 per phone and 20 per IP per hour.
- In production behind a reverse proxy, set `NUXT_TRUST_PROXY=true` so rate limits see real client IPs. Serve over HTTPS (`NUXT_PUBLIC_APP_URL=https://raymah.ir`) so cookies get the `Secure` flag.

## Catalog

- Admin → Products / Categories / Attributes / Media. Prices are entered in **Toman** and stored as **Rial**.
- Every product has at least one *variant* (price, discount, stock). For colors or sizes, pick the variant attributes in the editor and add one row per combination.
- Images are re-encoded to WebP at 320/720/1600 px with metadata (e.g. GPS) stripped. They are stored in the `uploads` volume (`NUXT_UPLOAD_DIR`) and served from `/media/…`. Uploads are validated by extension, MIME type and actual file content. SVG is not accepted.
- Search uses PostgreSQL trigram indexes. Persian/Arabic letter variants (ي/ی, ك/ک) and Persian digits are normalized.
- Shop URLs: `/products`, `/products/category/<slug>`, `/products/<slug>`. Filtered/sorted/search views are `noindex` with a canonical URL to the clean listing.

**Demo data** (with the app running): `pnpm demo:load` adds 4 categories, 3 attributes and 10 products tagged «نمونه» with generated images. `pnpm demo:remove` deletes all of it.

## Cart, checkout & payment

- Guests can fill a cart, which is stored in the browser. Login is required at checkout, and the guest cart is merged into the account at login.
- Prices, stock and totals are always computed on the server. The cart flags items that became unavailable or out of stock, had their quantity lowered, or changed price.
- Placing an order reserves the stock immediately: for 30 minutes with an online gateway, or for the hours set in admin (default 24) with card-to-card. If the order is not paid by then, it fails and the stock returns automatically (checked every minute).
- Payment success is decided only by server-side verification with the gateway. The callback is idempotent, and a paid order empties the purchased items from the cart.
- Order statuses: `pending → paid → processing → preparing → shipped → completed` (or `cancelled` / `failed`). Invalid jumps are rejected. Shipping requires a tracking code. Cancelling a paid order returns its stock and marks it **refund required**.
- The customer gets an SMS when an order is paid, shipped or cancelled.
- **Discount codes** (Admin → کدهای تخفیف): percentage (with an optional cap) or a fixed amount in Toman, with an optional minimum order, start/end dates (Jalali, end date inclusive), total and per-customer limits, and an on/off switch. The customer enters the code at checkout. It takes money off the items only, never shipping, and free shipping is judged on the discounted amount. At least 1,000 Toman always remains to pay. The code is re-checked when the order is placed, with the code locked so limits hold under simultaneous orders. A use is released if the order fails or is cancelled before payment. Used codes can be switched off but not deleted. Wrong guesses are limited to 20 per customer per hour.
- Shipping is a flat fee, free above a threshold. Both are set in `store.config.ts` under `shipping` (in Rial) and will be editable in admin Settings.

### Payment methods

The customer picks a method at checkout. A method is offered when it is **switched on** in Admin → روش‌های پرداخت **and** set up:

| Method | Set up by |
|---|---|
| Zarinpal | `NUXT_ZARINPAL_MERCHANT_ID` (`NUXT_ZARINPAL_SANDBOX=true` for the sandbox) |
| SnappPay (instalments) | `NUXT_SNAPPPAY_*` (five values from SnappPay). Only offered when SnappPay accepts the cart total. |
| TorobPay (instalments) | `NUXT_TOROBPAY_*` (from the TorobPay merchant panel). Only offered when TorobPay accepts the cart total. |
| DigiPay | `NUXT_DIGIPAY_*`. Credit/BNPL purchases are reported as delivered when the order is marked shipped. |
| Card-to-card | Card number and holder name on the admin page. The customer transfers, then enters the reference number; an admin approves or rejects it on the order page. |
| Test gateway | `NUXT_PAYMENT_PROVIDER=fake`: a built-in bank page at `/payment/fake-gateway`. No money moves; refused on an `https://` site. |

Gateways send customers back to `NUXT_PUBLIC_APP_URL/api/v1/payments/callback/<gateway>`, so `NUXT_PUBLIC_APP_URL` must be the real public address (e.g. `https://raymah.ir`) in production. Details: docs/deployment.md → *Payment methods*.

### Marketplaces

- **Torob:** product API v3 at `/torob_api/v3/products`, with Torob's signed requests verified (`NUXT_TOROB_PUBLIC_KEY`).
- **Digikala:** price and stock pushed to your seller-panel variants, matched by SKU = supplier code (`NUXT_DIGIKALA_API_TOKEN`). Includes a preview mode.

Both are switched on in Admin → یکپارچه‌سازی. Details: docs/deployment.md → *Marketplaces*.

## Content

- **Reviews:** signed-in customers can rate (1–5) and review products, one review per product. Reviews appear only after approval in Admin → Reviews. Editing a review sends it back for approval. Buyers get a «خریدار» badge, and the rating is included in Google's product data.
- **Blog:** Admin → Blog. Posts are written in Markdown, with a toolbar, image insertion from the media library and a preview. They can be saved as drafts or published, and have categories, tags, a cover image and SEO fields. URLs are `/blog`, `/blog/category/<slug>` and `/blog/<slug>`.
- **Pages:** Admin → Pages. The About page (`/about`) is always there and shows friendly default text until you write your own. Extra pages such as terms are served at `/pages/<slug>`.
- **Contact form** (`/contact`): messages arrive in Admin → Messages, with a badge for new ones. It is protected by a hidden honeypot field and a limit of 5 messages per IP per hour.
- Markdown is converted to HTML on the server when saved, with raw HTML disabled, so admin text cannot inject scripts.
- Slugs keep Persian letters but drop punctuation (e.g. «؟», «،»).

## Admin panel

- **Dashboard:** today's and 30-day sales, a daily revenue chart, order counts by status, recent orders and users, low-stock variants (≤ 3 left), and shortcuts to orders, reviews and messages waiting for you.
- **Reports:** today / yesterday / 7 days / 30 days / this (Persian) month / custom range typed as Persian dates. Shows revenue, paid orders, average order, items sold, new users, daily revenue and order charts, best sellers and status breakdown. Exports CSV.
  - Revenue counts only verified-paid orders (refunds excluded) and is bucketed by the Tehran calendar day.
- **Users:** search and filter by role or status. Each user page shows orders and total spent, and lets you assign roles, block or unblock, and sign the user out everywhere.
  - You can't block yourself, remove your own admin role, or remove the last active admin.
- **Roles:** create staff roles with chosen permissions, e.g. «order support» with only orders. The `admin` and `user` roles are fixed.
- **Settings:** shop name, tagline, logo, contact details, social links, brand colours (with a readability check for button text), default SEO text and shipping fee. Changes apply to the live site immediately, with no rebuild.

Dashboard sections and menu items appear only for the permissions a staff member has. The server enforces every permission independently.

## SEO & performance

- `/sitemap.xml` is generated live from the database. It lists products (with images), visible categories, blog posts, used blog categories and pages, and Persian URLs are percent-encoded.
- `/robots.txt` points to the sitemap and keeps crawlers out of admin, account, cart, checkout, payment and API URLs. **If `NUXT_PUBLIC_APP_URL` is not `https://…`, robots.txt blocks everything**, so local and staging copies are never indexed.
- Every public page has a unique title, a meta description (filled out automatically when short), an absolute canonical URL, Open Graph tags and valid JSON-LD.
  - JSON-LD covers Organization and WebSite (with search), Product (with offers and rating), BreadcrumbList and BlogPosting.
  - Filtered, sorted and search views are `noindex` with a canonical URL to the clean listing.
  - Private pages also send `X-Robots-Tag: noindex`.
- Performance:
  - HTML is compressed (brotli or gzip); JS, CSS and fonts are pre-compressed at build time and cached for a year.
  - Images are WebP with `srcset`; the hero image is preloaded.
  - The Persian font is one preloaded variable file, with fallback metrics so text doesn't shift when it loads.
- Lighthouse, mobile (Oct 2026, demo data):

  | Page | Performance | Accessibility | Best practices | SEO |
  |---|---|---|---|---|
  | Home | 92 | 100 | 100 | 100* |
  | Product listing | 89 | 100 | 100 | 100* |
  | Product page | 91 | 100 | 100 | 100* |
  | Blog post | 93 | 100 | 100 | 100* |

  Layout shift (CLS) is 0 on all four.

  \* 69 when tested on `http://localhost`, only because robots.txt intentionally blocks non-HTTPS hosts. Every other SEO check passes.

## Tests

`pnpm test` runs unit tests and, when `TEST_DATABASE_URL` is set, integration tests against a separate database. The database is created automatically, e.g. `raymah_test` in the compose Postgres, so `docker compose up -d db` must be running.

## Database migrations

1. Edit or add tables in `server/db/schema/` and export them from `schema/index.ts`.
2. Run `pnpm db:generate --name describe-change` and commit the SQL in `server/db/migrations/`.
3. Migrations apply on the next app start. Set `NUXT_RUN_MIGRATIONS=false` to disable this.

## Project layout

```
app/                 Nuxt frontend (pages, layouts, components/ui design system, composables)
server/api/v1/       REST API — responses are { data, meta? } or { error: { code, message, fields? } }
server/db/           Drizzle schema + SQL migrations
server/utils/        db connection, API helpers (defineApiHandler, AppError), store config
shared/              Types and utilities used by both app and server
store.config.ts      This store's branding defaults (admin Settings override them)
public/              Static assets (logo, favicon, robots.txt)
```

## Reusing the platform for another store

Change `store.config.ts`, replace the files in `public/`, and deploy with its own `.env` and database. Core code contains no store-specific values.

## Environment variables

See [.env.example](.env.example). Secrets live only in `.env`, which git ignores.

## Production

See **[docs/deployment.md](docs/deployment.md)**. In short:
1. In `.env`, set `APP_PORT=80`, `NUXT_PUBLIC_APP_URL` to the address customers use, strong secrets, and the SMS and payment gateway settings.
2. Put HTTPS in front (a CDN such as ArvanCloud, or your hosting panel) and set `NUXT_TRUST_PROXY=true`.
3. Run `docker compose up -d --build`, then schedule `deploy/backup.sh` daily.
4. To work with the database from your PC, use an SSH tunnel, or set `POSTGRES_BIND=0.0.0.0` with a firewall rule for your IP (§6 of the guide).

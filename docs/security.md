# Security notes

What the platform does to protect customers, orders and the admin panel, and what the operator must do.

## Built in

| Area | Measure |
|---|---|
| Login | Phone + one-time code. Codes are 5 digits from a secure RNG, stored as HMAC hashes, and expire after 2 minutes. A code is locked after 5 wrong attempts, can be resent after 60 s, and limits apply per phone (5/h) and per IP (20/h). Password reset reveals nothing about which numbers have accounts. |
| Passwords | Optional; hashed with Argon2. Failed logins are rate-limited per phone and per IP, and the response time is the same whether or not the account exists. |
| Sessions | Random 256-bit token in an `HttpOnly`, `SameSite=Lax` cookie, marked `Secure` whenever the request arrived over HTTPS (directly or via a trusted proxy). Only a SHA-256 hash is stored. The token rotates on login, and sessions slide-expire after 30 days. Logout, password change and blocking revoke sessions. |
| CSRF | State-changing API calls must come from the site's own origin (Origin / `Sec-Fetch-Site` check), on top of `SameSite` cookies. The one exception is `/api/v1/payments/callback/<gateway>`, where SnappPay and DigiPay POST from their own domain. That route reads no session and only acts on what the gateway confirms server-to-server. |
| Authorization | Permissions are checked on the server for every admin endpoint; a test fails if a new admin route forgets the check. Users can only see their own orders, addresses and reviews, and other users' records return 404 so IDs can't be probed. Lockout protection: admins can't block or demote themselves, or remove the last admin. |
| Input | Every request body and query is validated with Zod on the server. All SQL goes through Drizzle with bound parameters. |
| XSS | Vue escapes all output. Admin-written articles and pages are Markdown rendered on the server with raw HTML disabled and dangerous link schemes blocked. JSON-LD is serialized with `<` escaped. |
| Uploads | Admin-only. Each file is checked for size (10 MB), extension, declared type and real content (magic bytes), and decoded by sharp with a pixel limit. Every upload is re-encoded to WebP, which drops metadata such as GPS, and saved under a random name. SVG is not accepted. |
| Payments | Success is decided only by server-to-server verification with the gateway using the stored amount (DigiPay's reported amount and SnappPay's callback amount are also checked against it). Card-to-card payments become paid only when an admin with `order.manage` approves them; who approved and when is stored on the payment. Callbacks are idempotent and race-safe. Stock is reserved under row locks, so it can't be oversold. The fake gateway refuses to run on an HTTPS site. |
| Headers | `Content-Security-Policy` (self-hosted assets only, no framing by other sites, no plugins), `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`; HSTS on HTTPS requests. Private pages send `X-Robots-Tag: noindex` and `Cache-Control: no-store`. |
| Errors | Clients get a stable error code and a Persian message; stack traces and internal details are only logged on the server. |
| Secrets | Only in `.env`, which git ignores. `.env.example` contains no real values. |
| Contact form | Hidden honeypot field and a per-IP limit (5/h). |

## Operator checklist

- [ ] `NUXT_AUTH_SECRET` and `POSTGRES_PASSWORD` are long random values, unique to this server.
- [ ] The site is served over HTTPS (CDN or proxy) and `NUXT_PUBLIC_APP_URL=https://raymah.ir`. `NUXT_TRUST_PROXY=true` only when such a proxy is in front.
- [ ] The server firewall allows only 22 and 80/443. If `POSTGRES_BIND=0.0.0.0`, port 5432 is allowed **only from your IP**; better, use an SSH tunnel (docs/deployment.md §6). SSH uses keys only, not passwords.
- [ ] Backups run daily and are copied off the server; a restore has been tested.
- [ ] Admin and staff accounts use their own phone numbers. Staff get custom roles with only the permissions they need.
- [ ] The server and images are kept updated: `docker compose pull` for Postgres, and `git pull` + rebuild for the app.

## Known, accepted items

- **Remote database access (`POSTGRES_BIND=0.0.0.0`) is unencrypted** (no TLS on the database connection). Passwords are protected by SCRAM-SHA-256, but query results travel in readable form. Restrict the port by IP, or use the SSH tunnel instead.

- `pnpm audit` reports advisories in **build/development-only** packages (`node-forge` via the dev HTTPS helper, `braces` via build-time file globbing, `esbuild` dev server on Windows). None of them is included in the production server bundle (`.output/server`). As of Oct 2026, npm has no patched release for `node-forge` (1.4.0) or `braces` (3.0.3); update them when one is published.
- The CSP allows inline scripts, because Nuxt's hydration bootstrap is inline. It still blocks scripts from any other origin, framing by other sites, plugins and `<base>` hijacking.

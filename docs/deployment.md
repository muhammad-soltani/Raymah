# Deploying Raymah to production

This guide puts the shop on a Linux server with Docker. Two containers run: the app and PostgreSQL. The app serves the site directly on a port of your choice, usually 80.

```
Customers ──▶ [optional CDN / HTTPS proxy, e.g. ArvanCloud] ──▶ app :80  ──▶ db :5432
                                                                  │            ▲
                                                                  └ uploads    └── your PC (optional, see §6)
```

## 1. Server

- Ubuntu 22.04/24.04 (or any Linux with Docker), 2 vCPU, 2–4 GB RAM and 20 GB disk to start.
- Install Docker Engine with the Compose plugin: <https://docs.docker.com/engine/install/>.
- Open port **80** in the firewall; also open **443** if HTTPS terminates on this server. Open **5432** only if you need remote database access (§6), and only for your own IP.

## 2. HTTPS

The app itself speaks plain HTTP. For `https://raymah.ir`, put something in front that terminates TLS:
- **A CDN** such as ArvanCloud, with its SSL turned on and pointing at the server's port 80. Set `NUXT_TRUST_PROXY=true` so the app sees the real `https` scheme and visitor IP.
- **Your hosting panel's** reverse proxy or certificate feature works the same way.

Without HTTPS the shop still works over `http://`, but logins and payments then travel unencrypted. Use it only for testing.

> **The login bug that looked like "OTP accepted but not logged in"** happened when `NUXT_PUBLIC_APP_URL` was `https://…` but the site was opened over plain `http://`. The browser silently discarded the secure session cookie. The app now sets the cookie's `Secure` flag based on how each request actually arrives, and logs a warning (`[auth] NUXT_PUBLIC_APP_URL is https://… but login requests arrive over plain HTTP`) when the two disagree.

## 3. Get the code and configure

```bash
sudo mkdir -p /opt/raymah && sudo chown $USER /opt/raymah
git clone <your-repo-url> /opt/raymah
cd /opt/raymah
cp .env.example .env
```

Edit `.env`:

| Variable | Value |
|---|---|
| `APP_PORT` | `80` |
| `NUXT_PUBLIC_APP_URL` | The exact address customers use, e.g. `https://raymah.ir`. It is used for payment callbacks, canonical URLs and the sitemap. |
| `NUXT_TRUST_PROXY` | `true` behind a CDN or proxy; `false` if visitors reach the server directly. With `true` and no proxy, visitors could fake their IP and get around rate limits. |
| `POSTGRES_PASSWORD` | A long random password (`openssl rand -hex 24`). **Required** if the database is reachable remotely. |
| `NUXT_AUTH_SECRET` | A long random string (`openssl rand -base64 48`). |
| `NUXT_ADMIN_PHONE` | Your mobile number; it gets the admin role on startup. |
| `NUXT_SMS_PROVIDER` | `melipayamak` (or `kavenegar`) with its variables; see **SMS** below. |
| `NUXT_PAYMENT_PROVIDER` | Leave **empty** in production. (`fake` adds the test gateway and is refused on an `https://` site.) Real gateways are enabled by their credentials; see **Payment methods** below. |
| `POSTGRES_BIND` | Leave at `127.0.0.1` unless you need remote access (§6). |

`NUXT_DATABASE_URL` and `TEST_DATABASE_URL` are only used when running outside Docker.

Safety checks at startup:
- **The app refuses to start** if `NUXT_AUTH_SECRET` is missing or short, or if the fake payment gateway is configured on an `https://` address. The reason is shown in `docker compose logs app`.
- **With the console SMS provider**, login codes only appear in the log. The app logs a warning about this.

### SMS

**Melipayamak** (`NUXT_SMS_PROVIDER=melipayamak`). Every SMS is an approved pattern on the shared service line, so no sender line of your own is needed and messages reach numbers that block advertising.
1. Set `NUXT_MELIPAYAMAK_API_KEY` to the API key from console.melipayamak.com.
2. In the panel, register one pattern per message. Use the texts below; the values are `{0}`, `{1}`… in this order. Once each is approved, put its code in `.env`.

| Message | `.env` | Values | Pattern text |
|---|---|---|---|
| Login code | `NUXT_MELIPAYAMAK_OTP_BODY_ID` | {0} code | رایماه / کد ورود شما: {0} / این کد را در اختیار دیگران قرار ندهید. |
| Order paid | `NUXT_MELIPAYAMAK_PATTERN_ORDER_PAID` | {0} order number | رایماه / سفارش {0} با موفقیت پرداخت شد و به‌زودی آماده ارسال می‌شود. / سپاس از خرید شما |
| Order shipped | `NUXT_MELIPAYAMAK_PATTERN_ORDER_SHIPPED` | {0} order number, {1} tracking code | رایماه / سفارش {0} ارسال شد. / کد رهگیری مرسوله: {1} |
| Order cancelled | `NUXT_MELIPAYAMAK_PATTERN_ORDER_CANCELLED` | {0} order number | رایماه / سفارش {0} لغو شد. اگر مبلغی پرداخت کرده‌اید، بازگردانده می‌شود. |
| Card transfer rejected | `NUXT_MELIPAYAMAK_PATTERN_CARD_PAYMENT_REJECTED` | {0} order number | رایماه / واریز کارت به کارت سفارش {0} تأیید نشد. لطفاً دلیل را در صفحه سفارش ببینید و اطلاعات درست را ثبت کنید. |

Each « / » is a line break. The wording lives in `shared/utils/sms-templates.ts`; keep the two in sync. A message whose code is empty is skipped and logged. Login needs the login-code pattern.

**Kavenegar** (`NUXT_SMS_PROVIDER=kavenegar`): create a *Verify (lookup)* template whose text contains `%token` and put its name in `NUXT_KAVENEGAR_OTP_TEMPLATE`, along with `NUXT_KAVENEGAR_API_KEY`.

### Payment methods

Each gateway becomes available when its credentials are in `.env`. If only some of a gateway's variables are set, the app refuses to start and logs the names of the missing ones. You then switch each method on or off in **Admin → روش‌های پرداخت**, and customers see only the methods that are on. Gateways return customers to `NUXT_PUBLIC_APP_URL/api/v1/payments/callback/<gateway>`, which is sent with each payment.

| Method | `.env` | Notes |
|---|---|---|
| Zarinpal | `NUXT_ZARINPAL_MERCHANT_ID`, `NUXT_ZARINPAL_SANDBOX=false` | Test with sandbox `true` first. |
| SnappPay (instalments) | `NUXT_SNAPPPAY_BASE_URL`, `_USERNAME`, `_PASSWORD`, `_CLIENT_ID`, `_CLIENT_SECRET` | All five come from SnappPay. Give them `https://raymah.ir` as the return-URL base and the **server's IP** for their whitelist. Checkout asks SnappPay whether the cart total is eligible and hides the option if not. A payment is verified and settled immediately; if settling fails it is reverted. |
| TorobPay (instalments) | `NUXT_TOROBPAY_USERNAME`, `_PASSWORD`, `_CLIENT_ID`, `_CLIENT_SECRET` (optional `NUXT_TOROBPAY_BASE_URL`, default `https://cpg.torobpay.com`) | Credentials come from the TorobPay merchant panel. TorobPay uses the same flow as SnappPay: an eligibility check at checkout, then verify, then settle, with a revert if settling fails. |
| DigiPay | `NUXT_DIGIPAY_USERNAME`, `_PASSWORD`, `_CLIENT_ID`, `_CLIENT_SECRET`, `NUXT_DIGIPAY_SANDBOX`, `NUXT_DIGIPAY_TICKET_TYPE` (default 11) | Type 11 lets the customer pay by wallet, card, or DigiPay credit if your contract includes it. For credit/BNPL purchases the shop reports delivery to DigiPay automatically when you mark the order **shipped**. If that report fails, a note appears in the order history; record the delivery in the DigiPay panel instead. |
| Card-to-card | none | Enter the card number, holder name (and optionally bank, Sheba and instructions) on the admin page, plus how many hours the customer has to pay. See below. |

**Card-to-card flow:**
1. The customer chooses card-to-card. The order is created and its items are reserved for the configured hours (default 24).
2. The order page shows the card and amount. After transferring, the customer enters the bank reference number, the last 4 digits of their card, and the date and time.
3. The order shows as *در انتظار تأیید واریز* in **Admin → سفارش‌ها**, which has a filter for these and counts them in the sidebar badge. Check your bank account, then open the order and press **تأیید واریز** (the order becomes paid) or **رد واریز** with a reason. On a reject, the customer gets an SMS and can submit corrected details within a fresh window.
4. While a transfer is waiting for review, the order does not expire.

### Marketplaces (Torob, Digikala)

Both are switched on in **Admin → یکپارچه‌سازی**; their secrets go in `.env`.

**Torob (product API v3).** Torob reads your products directly from `https://raymah.ir/torob_api/v3/products`, which the admin page shows with a copy button. Register that address in the Torob shop panel.
- Torob signs every request with an Ed25519 token (`X-Torob-Token`). Copy Torob's public key from its API v3 document into `NUXT_TOROB_PUBLIC_KEY`. A PEM key works, on one line with `
` between lines. Until the key is set and the switch is on, the address answers 404. Requests without a valid token for raymah.ir get 401, and the latest refused request is shown in admin.
- Each active variant is one Torob item, and the variants of a product are grouped together. Prices are sent in **Toman** (current price, plus old price when discounted). The link opens the product page with that variant selected.

**Digikala (seller panel sync).** Price and stock flow one way, from this shop to your Digikala listings. Orders placed on Digikala are not pulled back.
1. In the Digikala seller panel, create an API token and put it in `NUXT_DIGIKALA_API_TOKEN`.
2. For each Digikala variant, set its supplier code (کد تأمین‌کننده) to the **SKU** of the matching variant here. Variants without a SKU can't be matched.
3. On the admin page, choose what to send (price, stock, or both) and an optional price increase in percent, for example to cover commission. Prices are rounded up to 100 Toman.
4. Press **پیش‌نمایش تغییرات**. It lists every change it would make without sending anything, plus the SKUs that have no match on Digikala. Check that the prices look right, then press **همگام‌سازی اکنون** or switch on the automatic sync (every 10 minutes).

Stock sent to Digikala is what is available here after reservations. Hidden or deactivated variants send 0.

## 4. Start

```bash
docker compose up -d --build
docker compose ps          # app should be "healthy"
docker compose logs -f app # migrations, admin setup, warnings
```

Open the site, log in with `NUXT_ADMIN_PHONE` and go to `/admin`:
1. In **Settings**, set the contact details, social links and shipping fee.
2. In **Pages**, write the About page.
3. Add products. Remove the demo data first if you loaded it (`pnpm demo:remove`).

On HTTPS, check that `/robots.txt` shows `Disallow: /admin` and a `Sitemap:` line, then submit `/sitemap.xml` in Google Search Console. On plain HTTP, robots.txt blocks all crawlers on purpose.

## 5. Backups

```bash
./deploy/backup.sh       # database dump + images archive in backups/, keeps 14 days
crontab -e               # daily at 03:30:
30 3 * * * cd /opt/raymah && ./deploy/backup.sh >> backups/backup.log 2>&1
```

Copy `backups/` off the server regularly; a backup on the same disk does not survive a disk failure.

Restore (stops the app, replaces the database and images, starts the app):

```bash
./deploy/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/uploads-YYYYMMDD-HHMMSS.tar.gz
```

## 6. Connecting to the database from your PC

**Option A — SSH tunnel (recommended; nothing is exposed).** Keep `POSTGRES_BIND=127.0.0.1` and run this on your PC:

```bash
ssh -N -L 5433:127.0.0.1:5432 user@your-server
```

Then connect your database tool to `localhost:5433` with user `raymah` and your `POSTGRES_PASSWORD`. The traffic is encrypted by SSH, and the database port is never open to the internet. Tools like DBeaver, DataGrip and pgAdmin also have a built-in "SSH tunnel" option.

**Option B — open the port.** In `.env` set `POSTGRES_BIND=0.0.0.0`, then run `docker compose up -d`. Connect to `your-server-ip:5432`. Before doing this:
- **Restrict the port to your IP** in the server firewall. Bots scan port 5432 constantly. Two examples, depending on your setup:
  - **Hosting provider's firewall:** allow port 5432 from your IP only and deny everything else. This covers Docker, which bypasses `ufw` for published ports.
  - **On the server itself:**
    ```bash
    sudo iptables -I DOCKER-USER -p tcp --dport 5432 ! -s YOUR.PC.IP -j DROP
    ```
- **Use a long random `POSTGRES_PASSWORD`.** Passwords are checked with SCRAM-SHA-256, so the password itself isn't sent over the wire.
- **Know that the traffic is not encrypted** (no TLS on the database connection). Customer data in query results crosses the internet in readable form. Prefer Option A for anything beyond occasional use.
- **For day-to-day viewing**, consider a separate read-only database user:
  ```sql
  CREATE ROLE viewer LOGIN PASSWORD '…';
  GRANT CONNECT ON DATABASE raymah TO viewer;
  GRANT USAGE ON SCHEMA public TO viewer;
  GRANT SELECT ON ALL TABLES IN SCHEMA public TO viewer;
  ```

## 7. Updating

```bash
cd /opt/raymah
./deploy/backup.sh
git pull
docker compose up -d --build
```

Migrations run automatically when the new container starts.

## 8. Logs and monitoring

- **Logs:** `docker compose logs -f app` (or `db`). Logs rotate automatically (5 × 10 MB per service).
- **Health:** `/api/v1/health` returns `{"data":{"status":"ok"}}` when the app and database are up. Point an uptime monitor at it.
- **Restarts:** containers restart automatically after crashes and reboots.

## 9. Running locally

`docker compose up -d --build` with the defaults runs the shop on <http://localhost:8200>, with the database reachable only from the same machine. In this mode robots.txt blocks crawlers and the fake payment gateway is allowed.

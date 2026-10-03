# Deploying Raymah to production

This guide puts the shop on a Linux server at `https://raymah.ir` with Docker. Caddy handles HTTPS: it gets and renews Let's Encrypt certificates automatically.

```
Internet ──443/80──▶ Caddy (TLS, HSTS, compression)
                       │
                       ▼
                     app:3000 (Nuxt/Nitro)  ──▶  db:5432 (PostgreSQL)
                       │
                       └── uploads volume (product images)
```

Only Caddy is reachable from outside. The app and the database listen on the internal Docker network only.

## 1. Server

- Ubuntu 22.04/24.04 (or any Linux with Docker), 2 vCPU, 2–4 GB RAM and 20 GB disk to start.
- Install Docker Engine with the Compose plugin: <https://docs.docker.com/engine/install/>.
- Open ports **80** and **443** (TCP, plus UDP 443 for HTTP/3) in the firewall. Port 80 is needed for certificate issuance and the HTTP→HTTPS redirect.

## 2. DNS

Point both `raymah.ir` and `www.raymah.ir` at the server (A record, plus AAAA if it has IPv6). Wait until `ping raymah.ir` resolves to the server before the first start, or certificate issuance will fail and retry.

> **Using a CDN or proxy in front (e.g. ArvanCloud)?** Either set it to pass traffic through (DNS only) so Caddy can get certificates, or terminate TLS at the CDN. In the second case, replace the `{$SITE_DOMAIN}` block's automatic HTTPS with the CDN's origin certificate (`tls /path/cert.pem /path/key.pem`) in `deploy/Caddyfile`.

## 3. Get the code and configure

```bash
sudo mkdir -p /opt/raymah && sudo chown $USER /opt/raymah
git clone <your-repo-url> /opt/raymah
cd /opt/raymah
cp .env.example .env
```

Edit `.env`. At minimum:

| Variable | Value |
|---|---|
| `COMPOSE_FILE` | `docker-compose.yml:docker-compose.prod.yml` (adds Caddy and hides internal ports) |
| `SITE_DOMAIN` | `raymah.ir` |
| `ACME_EMAIL` | an address for Let's Encrypt expiry notices |
| `NUXT_PUBLIC_APP_URL` | `https://raymah.ir` (used for payment callbacks, canonical URLs, sitemap, cookies) |
| `POSTGRES_PASSWORD` | a long random password (`openssl rand -hex 24`) |
| `NUXT_AUTH_SECRET` | a long random string (`openssl rand -base64 48`) |
| `NUXT_ADMIN_PHONE` | your mobile number; it gets the admin role on startup |
| `NUXT_SMS_PROVIDER` | `kavenegar`, plus `NUXT_KAVENEGAR_API_KEY`, `NUXT_KAVENEGAR_OTP_TEMPLATE` and, optionally, `NUXT_KAVENEGAR_SENDER` |
| `NUXT_PAYMENT_PROVIDER` | `zarinpal`, plus `NUXT_ZARINPAL_MERCHANT_ID`; set `NUXT_ZARINPAL_SANDBOX=false` for real payments |

`NUXT_DATABASE_URL` and `TEST_DATABASE_URL` are only used outside Docker; inside Docker the database URL is built automatically.

Safety checks at startup:
- **The app refuses to start** if `NUXT_AUTH_SECRET` is missing or short, or if the fake payment gateway is configured on an `https://` address. The error is printed in `docker compose logs app`.
- **With the console SMS provider**, the app logs a warning: login codes are not sent to phones, only written to the log.

**Kavenegar template:** in the Kavenegar panel create a *Verify (lookup)* template whose text contains `%token`, e.g. `کد ورود شما به رایماه: %token`, and put its name in `NUXT_KAVENEGAR_OTP_TEMPLATE`.

**Zarinpal:** the callback URL is `https://raymah.ir/api/v1/payments/callback` and is sent automatically with each payment. Test with `NUXT_ZARINPAL_SANDBOX=true` first.

## 4. Start

```bash
docker compose up -d --build
docker compose ps          # app should be "healthy"
docker compose logs -f app # migrations, admin setup, warnings
```

Open `https://raymah.ir`, log in with `NUXT_ADMIN_PHONE`, then go to `/admin`:
1. In **Settings**, set the shop's contact details, social links and shipping fee.
2. In **Pages**, write the About page.
3. Add categories and products.

If you loaded demo data earlier, remove it with `pnpm demo:remove`.

Then check:
- `https://raymah.ir/robots.txt` shows `Disallow: /admin` and a `Sitemap:` line, not `Disallow: /`.
- `https://raymah.ir/sitemap.xml` lists your products.
- Submit the sitemap in Google Search Console.

## 5. Backups

`deploy/backup.sh` writes a database dump and an archive of uploaded images to `backups/`, keeping 14 days by default.

```bash
./deploy/backup.sh
crontab -e   # daily at 03:30:
30 3 * * * cd /opt/raymah && ./deploy/backup.sh >> backups/backup.log 2>&1
```

**Copy `backups/` off the server** regularly, e.g. with `rclone` to object storage or `rsync` to another machine. A backup on the same disk does not survive a disk failure.

Restore (stops the app, replaces the database and images, starts the app):

```bash
./deploy/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/uploads-YYYYMMDD-HHMMSS.tar.gz
```

Test a restore occasionally, ideally on a spare server, so you know it works before you need it.

## 6. Updating

```bash
cd /opt/raymah
./deploy/backup.sh
git pull
docker compose up -d --build
```

Database migrations run automatically when the new container starts. The old container keeps serving until the new image is built; the switch takes a few seconds.

## 7. Logs and monitoring

- **Logs:** `docker compose logs -f app` for the app, and `docker compose logs -f caddy` for access logs in JSON. Logs rotate automatically (5 × 10 MB per service).
- **Health:** `https://raymah.ir/api/v1/health` returns `{"data":{"status":"ok"}}` when the app and database are up. Point an uptime monitor at it.
- **Restarts:** containers restart automatically after crashes and server reboots (`restart: unless-stopped`).

## 8. Running locally without HTTPS

Without `COMPOSE_FILE`, `docker compose up -d --build` runs the app on <http://localhost:8200>. In that mode:
- `robots.txt` blocks all crawlers.
- The fake payment gateway is allowed.
- Cookies are not marked `Secure`.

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
| `NUXT_SMS_PROVIDER` | `kavenegar`, plus `NUXT_KAVENEGAR_API_KEY`, `NUXT_KAVENEGAR_OTP_TEMPLATE` and, optionally, `NUXT_KAVENEGAR_SENDER`. |
| `NUXT_PAYMENT_PROVIDER` | `zarinpal`, plus `NUXT_ZARINPAL_MERCHANT_ID`; `NUXT_ZARINPAL_SANDBOX=false` for real payments. |
| `POSTGRES_BIND` | Leave at `127.0.0.1` unless you need remote access (§6). |

`NUXT_DATABASE_URL` and `TEST_DATABASE_URL` are only used when running outside Docker.

Safety checks at startup:
- **The app refuses to start** if `NUXT_AUTH_SECRET` is missing or short, or if the fake payment gateway is configured on an `https://` address. The reason is shown in `docker compose logs app`.
- **With the console SMS provider**, login codes only appear in the log. The app logs a warning about this.

**Kavenegar template:** in the Kavenegar panel create a *Verify (lookup)* template whose text contains `%token`, e.g. `کد ورود شما به رایماه: %token`, and put its name in `NUXT_KAVENEGAR_OTP_TEMPLATE`.

**Zarinpal:** the callback URL `NUXT_PUBLIC_APP_URL/api/v1/payments/callback` is sent with each payment. Test with `NUXT_ZARINPAL_SANDBOX=true` first.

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

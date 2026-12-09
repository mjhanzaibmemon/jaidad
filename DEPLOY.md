# Jaidad OS — live deploy (AWS EC2 / Lightsail / any Ubuntu VPS)

One server runs everything with Docker Compose:

| Container | Kaam |
|---|---|
| `app` | Next.js production server (migrations khud chalti hain start par) |
| `db` | PostgreSQL 16 (internet par open nahi) |
| `caddy` | HTTPS — Let's Encrypt certificate khud leta aur renew karta hai |
| `ops` | Raat 2 baje (PKT) database backup (14 din rakhta hai), subah 6 baje daily jobs (`/api/cron/daily`) |

## 1. Server

- **Size:** EC2 `t3.small` (2 GB RAM) ya Lightsail $10 plan se shuru karein. 20+ agencies ke baad `t3.medium`.
- **OS:** Ubuntu 24.04 LTS, 30 GB gp3 disk.
- **Region:** `me-central-1` (UAE) ya `ap-south-1` (Mumbai) — Pakistan se kam latency.
- **Security group:** inbound 22 (sirf aap ka IP), 80, 443. Baqi sab band.
- **Elastic IP** attach karein.

## 2. Domain

DNS mein `A` record: `app.yourdomain.pk → <Elastic IP>`. Propagate hone dein (`nslookup app.yourdomain.pk`).

## 3. Docker install

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER && newgrp docker
docker compose version
```

## 4. Code server par

Git repo se (`git clone …`) ya `scp -r jaidad ubuntu@<ip>:~/` — `node_modules`, `.next`, `.env`, `uploads` copy na karein.

## 5. Settings

```bash
cd ~/jaidad
cp .env.production.example .env.production
for k in POSTGRES_PASSWORD SESSION_SECRET ENCRYPTION_KEY CRON_SECRET; do echo "$k=$(openssl rand -hex 32)"; done
nano .env.production   # DOMAIN, ACME_EMAIL, upar wale secrets, DEEPSEEK_API_KEY, WhatsApp
chmod 600 .env.production
```

`ENCRYPTION_KEY` baad mein **mat badlein** — WhatsApp tokens aur SMTP passwords is se encrypted hain.

## 6. Start

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml logs -f app     # "applying database migrations" → "starting server"
curl https://app.yourdomain.pk/api/health                  # {"ok":true,"db":"up"}
```

Phir `https://app.yourdomain.pk/signup` se pehla account (aap ki apni agency) banayein. Production mein demo data nahi hota.

## 7. WhatsApp (jab Meta app tayyar ho)

Meta app → WhatsApp → Configuration:
- Callback URL: `https://app.yourdomain.pk/api/whatsapp/webhook`
- Verify token: wahi jo `.env.production` mein `WHATSAPP_VERIFY_TOKEN`
- Subscribe: `messages`

Har agency apna Phone number ID aur token app ki Settings mein daalti hai.

## Roz ka kaam

| Kaam | Command |
|---|---|
| Update deploy | `git pull && docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build` |
| Logs | `docker compose -f docker-compose.prod.yml logs -f --tail=200 app` |
| Backups | `ls -lh ~/jaidad/backups` (`last-cron.json` mein daily jobs ka natija) |
| Backups off-server (zaroori) | `aws s3 sync ~/jaidad/backups s3://<bucket>/jaidad-backups/` ko host cron mein daily lagayein (EC2 IAM role ke saath) |
| Restore | `docker compose -f docker-compose.prod.yml exec -T db pg_restore -U jaidad -d jaidad --clean --if-exists < backups/<file>.dump` |
| DB shell | `docker compose -f docker-compose.prod.yml exec db psql -U jaidad` |

## Pehli dafa ke baad check karein

- [ ] `https://` par lock dikhta hai, `http://` khud redirect hota hai
- [ ] `/api/health` → ok
- [ ] Signup, login, lead banana, document upload, proposal link client ki taraf se khulna
- [ ] Agle din `backups/` mein `.dump` file aur `last-cron.json` mein `"ok":true`
- [ ] Restore ek dafa kisi test DB par try karein — bina test kiye backup, backup nahi

## Abhi ki hadood

- Uploaded documents server ki disk (Docker volume `uploads`) par hain — backups mein database aata hai, files nahi. Files ke liye volume ko bhi S3 sync karein, ya agla qadam: S3 storage.
- Login rate limit ek server ke liye hai; multiple servers par Redis chahiye.
- Subscription billing (agencies se fees) abhi manual hai.

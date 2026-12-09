# REXIZSHOP Storefront

Dark Gaming storefront & mobile-first Admin catalog for **Golden Spatula** accounts and **TFT Mythic Chibis**, built with React 19 + Vite + Tailwind CSS v4 + Express 5 + SQLite (`node:sqlite`), ready for Railway.

## Quick Start (Local)

```powershell
# 1. Install dependencies
npm run install:all

# 2. Build React frontend
npm run build

# 3. Start production server (http://localhost:3002)
npm start
```

- **Storefront:** `http://localhost:3002/`
- **Admin Backend:** `http://localhost:3002/admin`
- **Default Admin Password (first boot):** `admin1234` — change immediately in **Admin → ตั้งค่าร้าน → เปลี่ยนรหัสผ่านแอดมิน**.

## Deploying to Railway

1. Create a **new Railway service** from this repo (`e:\Rexizshop-Store`).
2. Attach a **Railway Volume** mounted at `/data` (this persists both `store.db` and all uploaded WebP screenshots across redeploys).
3. Add environment variables in Railway:
   - `DATA_DIR=/data`
   - `DEFAULT_ADMIN_PASSWORD=<your-strong-password>` (only used on first boot)
   - `ALLOWED_ORIGIN=https://<your-store>.up.railway.app`
   - `TURNSTILE_SITE_KEY=<your-cloudflare-site-key>` *(recommended: auto-enables Cloudflare Turnstile anti-bot on `/admin` login)*
   - `TURNSTILE_SECRET_KEY=<your-cloudflare-secret-key>`
4. Generate a free Railway domain (`*.up.railway.app`) in Service → Settings → Networking.

## Built-in Security & Anti-Bot
- **Cloudflare Turnstile Anti-Bot:** Pre-wired into `/admin` login — add `TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` in Railway (create a free widget in Cloudflare Dashboard → Turnstile for your `*.up.railway.app` hostname) and it activates automatically.
- **Multi-Layer Rate Limiting:** `/api/admin/login` (5 attempts / 15 min per IP), `/api/*` public endpoints (120 req / min per IP), and admin uploads (60 req / 5 min per IP), with automatic IP bucket cleanup and `CF-Connecting-IP` support.
- **HTTP Security Headers:** Strict `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `HSTS` on HTTPS, and `X-Powered-By` disabled.
- **Auth & Upload Safety:** `scrypt` salted password hashing, HMAC-SHA256 signed tokens with secret rotation on password change, strict MIME image upload filtering + Sharp WebP re-encoding, and HTTPS `docs.google.com` SSRF guard on Google Sheet sync.

## Setting Up TFT Mythic Chibi Auto-Sync (Google Sheets)

1. Go to `/admin` → **TFT Sync**.
2. Click **ซิงค์ข้อมูลจิบิจาก Riot ทันที** to auto-fetch all official Mythic-only Chibi avatars from CommunityDragon.
3. Click **ดาวน์โหลดเทมเพลต CSV สำหรับ Google Sheet** and import it into Google Sheets.
4. Mark `TRUE` (or `มีของ`) in the `In Stock` column and fill `Price`, `Installment`, `Note`.
5. In Google Sheets, click **File → Share → Publish to web → CSV (.csv)**, copy the link, paste it into **Admin → TFT Sync**, and click **บันทึกและซิงค์สต็อกจากชีตทันที**.
6. The server automatically refreshes your Google Sheet every 10 minutes (plus manual refresh anytime).

## Uploading Golden Spatula Accounts (`handoff.json` + Poster)

1. Go to `/admin` → **เพิ่มไอดี**.
2. Upload your exported poster(s) (`<8-digit-price>_<id>exported.png`, e.g. `00000649_0026exported.png`) — Account Code and Cash Price auto-fill from the filename, and images are compressed to crisp WebP automatically.
3. Upload one or more `handoff.json` files for that account — the server merges multiple capture rounds per category (`characters`, `arena`, `diamonds`, `avatars`, `rp_weekly`), preserves `null` as unconfirmed, and indexes all `status === "owned"` Chibis & Arenas for instant storefront search.
4. Fill Rank, Bind Status, and any Installment overrides, then publish.

# AI Tools BD — Telegram Channel Auto Post Generator Bot

Admin-only Node.js bot + mobile web panel. Send a daily product list (text or
`.txt`), preview one generated post per product, edit any post, then Publish
All to one or more Telegram channels. SQLite database, no npm dependencies.

> Buyer names/IDs are fictional. Every generated post is labelled
> **"(Sample)"** with *"fictional buyer, not a real transaction"* so the
> channel never presents them as real purchases.

## Features
- Telegram bot (long polling) **and** web admin panel, same backend/database
- Admin-only: Telegram numeric ID allowlist + password-protected web panel
- Bulk text or `.txt` upload; exact product name & price preserved, skipped
  lines reported, nothing invented
- Store API fetch (`/fetch` in bot, button in web panel): pulls in-stock
  products with exact `price_usdt` and product image from
  `https://aitoolsbddigitalstore.vercel.app/app/api/products` (POST),
  posts go out as photo + caption with Open in App / Buy in Bot buttons
- Random product order, random gap between posts (default 30s–5min, or fixed
  30s / 1min / 5min chosen at publish time) — never all at once by default
- Unique fictional buyer name + masked User ID (e.g. `47•••28`) per post
- Preview before publishing; every post individually editable (bot ✏️ Edit
  buttons or web textareas); Publish All / Cancel
- Multiple channels; real Telegram Bot API errors shown (no fake success)
- Duplicate-proof: each post×channel delivery is recorded; retries only send
  what failed; 429 rate limits handled; full publishing history

## Setup
1. Create a bot with [@BotFather](https://t.me/BotFather) → copy the token.
2. Get your numeric Telegram ID from [@userinfobot](https://t.me/userinfobot).
3. Add the bot as an **admin** of your channel (permission: *Post messages*).
4. Configure and run (Node.js ≥ 22.5):
   ```bash
   cp .env.example .env   # fill in token, ADMIN_IDS, ADMIN_PASSWORD, SESSION_SECRET
   npm test               # optional sanity check
   npm start
   ```
5. In Telegram, message your bot: `/addchannel @yourchannel`
   (private channel: forward a channel message to @userinfobot to get its
   `-100…` ID, then `/addchannel -100…`).
6. Send `/fetch` to pull products straight from the store API
   (`PRODUCTS_API_URL`), or send a product list manually. Check the preview,
   then tap a Publish button (random 30s–5min gap by default).
   Web panel: `http://localhost:3000`

Example input:
```
CapCut Pro 1M - 1.77 USDT
ChatGPT Plus 1M - 3.50 USDT
Canva Pro 1Y - 2.50 USDT
```

## Deployment (free, 24/7 — Render)
1. Put this folder in a GitHub repo (private is fine; never commit `.env`).
2. [render.com](https://render.com) → New → Blueprint → pick the repo
   (`render.yaml` is included, free plan).
3. Fill the env vars Render asks for: `TELEGRAM_BOT_TOKEN`, `ADMIN_IDS`,
   `ADMIN_PASSWORD`, `CHANNEL_IDS` (optional).
4. Deploy. The bot polls Telegram and the web panel is at your Render URL.
   A built-in keep-alive pings `/health` every 10 min so the free instance
   does not sleep. For extra safety add a free [UptimeRobot](https://uptimerobot.com)
   monitor on `https://<your-app>.onrender.com/health` (5-min interval).
5. Note: Render free disk is ephemeral — history/drafts reset if the
   instance restarts or you redeploy. Channels can be re-added with
   `/addchannel`, or set `CHANNEL_IDS` so they survive restarts.

## Other deployment
- **Docker:** `docker build -t tg-post-bot . && docker run -d --env-file .env -p 3000:3000 -v tgdata:/app/data tg-post-bot`
- **VPS:** clone, create `.env`, `npm start` under pm2 (`pm2 start src/index.js --name tg-post-bot`) or a systemd unit. Put the web panel behind HTTPS (Caddy/Nginx) before exposing it.
- **Render/Railway/Fly:** deploy as a web service with the `.env` values as
  environment variables and a persistent volume mounted at `data/`
  (otherwise history resets on redeploy). Run **one instance only** — two
  pollers on one token cause Telegram 409 conflicts.

## Security
- Token/password live only in `.env` / environment variables — never commit `.env`.
- Only `ADMIN_IDS` can command the bot; everyone else gets "Admin only."
- Web sessions are HMAC-signed, HttpOnly cookies; use a long random
  `ADMIN_PASSWORD` and `SESSION_SECRET`, and HTTPS in production.

## Structure
```
src/index.js      entry point          src/bot.js       Telegram commands/buttons
src/server.js     web panel API        src/publisher.js idempotent publishing
src/parser.js     product list parsing src/generator.js fictional identities + format
src/db.js         SQLite persistence   src/telegram.js  Bot API client
public/           mobile web UI        test/            node --test suite
```

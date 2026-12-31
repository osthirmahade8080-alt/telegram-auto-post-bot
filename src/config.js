'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Tiny .env loader (no dependencies). Real environment variables win.
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const list = (v) => (v || '').split(',').map((s) => s.trim()).filter(Boolean);
module.exports = {
  token: process.env.TELEGRAM_BOT_TOKEN || '',
  adminIds: new Set(list(process.env.ADMIN_IDS)),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  sessionSecret: process.env.SESSION_SECRET || '',
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  channelIds: list(process.env.CHANNEL_IDS || '-1002464171850,-1002511925838'), // Bangla channel, restart-eo thakbe
  storeName: process.env.STORE_NAME || 'AI Tools BD | Digital Store',
  timezone: process.env.TIMEZONE || 'Asia/Dhaka',
  databasePath: path.resolve(__dirname, '..', process.env.DATABASE_PATH || './data/bot.sqlite'),
  // Random gap between posts (seconds). Default: 30s–5min, never all at once.
  delayMinSeconds: Math.max(0, Number(process.env.POST_DELAY_MIN_SECONDS ?? 30)),
  delayMaxSeconds: Math.max(0, Number(process.env.POST_DELAY_MAX_SECONDS ?? 300)),
  productsApiUrl: process.env.PRODUCTS_API_URL || 'https://aitoolsbddigitalstore.vercel.app/app/api/products',
  productsApiBody: process.env.PRODUCTS_API_BODY || '',
  productsApiKey: process.env.PRODUCTS_API_KEY || '',
  buyUrl: process.env.BUY_URL || 'https://t.me/AIToolsBDStoreBot',
  miniAppUrl: process.env.MINI_APP_URL || 'https://t.me/AIToolsBDStoreBot?startapp',
  // Deposit posts mixed into API fetches: ratio vs purchases (0.33 = 1 per 3).
  depositRatio: Math.max(0, Number(process.env.DEPOSIT_RATIO ?? 0.33)),
  depositImageUrl: process.env.DEPOSIT_IMAGE_URL || 'https://shadhin-auto-post-bot.onrender.com/deposit2.jpg',
};

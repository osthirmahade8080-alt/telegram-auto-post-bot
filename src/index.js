'use strict';
const config = require('./config');
const { Db } = require('./db');
const { Telegram } = require('./telegram');
const { startBot } = require('./bot');
const { startServer } = require('./server');
const { startAutoScheduler } = require('./auto');

const db = new Db(config.databasePath);
for (const id of config.channelIds) db.addChannel(id);
const tg = config.token ? new Telegram(config.token) : null;
if (!tg) console.warn('⚠️ TELEGRAM_BOT_TOKEN not set — web panel only, publishing disabled.');
else if (!config.adminIds.size) console.warn('⚠️ ADMIN_IDS not set — bot will refuse everyone.');
else startBot(db, tg, config);
startServer(db, tg, config);
startAutoScheduler(db, tg, config);

// Free hosts (Render) sleep after ~15 min without HTTP traffic.
// Ping our own public /health every 10 min to stay awake 24/7.
const publicUrl = process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL;
if (publicUrl) {
  setInterval(() => fetch(`${publicUrl.replace(/\/$/, '')}/health`).catch(() => {}), 10 * 60 * 1000);
  console.log('Keep-alive ping on:', publicUrl);
}

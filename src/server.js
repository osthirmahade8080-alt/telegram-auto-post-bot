'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createDraftFromText, createDraftFromProducts } = require('./service');
const { fetchProducts } = require('./productsApi');
const { publishDraft } = require('./publisher');
const { getAuto, setAuto } = require('./auto');

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg', '.png': 'image/png' };

function startServer(db, tg, config) {
  const secret = config.sessionSecret || crypto.randomBytes(32).toString('hex');
  const sign = (v) => crypto.createHmac('sha256', secret).update(v).digest('hex');
  const makeSession = () => { const v = `${Date.now() + 7 * 864e5}`; return `${v}.${sign(v)}`; };
  const validSession = (cookie) => {
    const m = /(?:^|;\s*)session=([^;]+)/.exec(cookie || '');
    if (!m) return false;
    const [exp, sig] = decodeURIComponent(m[1]).split('.');
    return Number(exp) > Date.now() && sig && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(exp)));
  };
  const send = (res, code, body, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type, 'x-content-type-options': 'nosniff' });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  const readBody = (req) => new Promise((resolve, reject) => {
    let data = ''; req.on('data', (c) => { data += c; if (data.length > 500_000) reject(new Error('Body too large')); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('Invalid JSON')); } });
  });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/health') return send(res, 200, { ok: true });
      if (!url.pathname.startsWith('/api/')) {
        const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const full = path.join(PUBLIC, path.normalize(file));
        if (!full.startsWith(PUBLIC) || !fs.existsSync(full)) return send(res, 404, 'Not found', 'text/plain');
        return send(res, 200, fs.readFileSync(full), TYPES[path.extname(full)] || 'text/plain');
      }
      if (url.pathname === '/api/login' && req.method === 'POST') {
        if (!config.adminPassword) return send(res, 503, { error: 'ADMIN_PASSWORD is not set on the server.' });
        const { password } = await readBody(req);
        const ok = typeof password === 'string' && password.length === config.adminPassword.length &&
          crypto.timingSafeEqual(Buffer.from(password), Buffer.from(config.adminPassword));
        if (!ok) return send(res, 401, { error: 'Wrong password.' });
        res.setHeader('set-cookie', `session=${encodeURIComponent(makeSession())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 86400}`);
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/telegram-login' && req.method === 'POST') {
        // Mini App auto-login: verify Telegram initData signature with the bot token.
        if (!config.token) return send(res, 503, { error: 'Bot token is not set on the server.' });
        const { initData } = await readBody(req);
        if (!initData || typeof initData !== 'string') return send(res, 400, { error: 'No Telegram data.' });
        const params = new URLSearchParams(initData);
        const hash = params.get('hash'); params.delete('hash');
        const dataCheck = [...params.entries()].sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${k}=${v}`).join('\n');
        const secretKey = crypto.createHmac('sha256', 'WebAppData').update(config.token).digest();
        const expected = crypto.createHmac('sha256', secretKey).update(dataCheck).digest('hex');
        const okHash = hash && hash.length === expected.length &&
          crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
        const authDate = Number(params.get('auth_date') || 0);
        if (!okHash || Math.abs(Date.now() / 1000 - authDate) > 86400) {
          return send(res, 401, { error: 'Telegram verification failed.' });
        }
        let user = null;
        try { user = JSON.parse(params.get('user') || 'null'); } catch { /* ignore */ }
        if (!user || !config.adminIds.has(String(user.id))) {
          return send(res, 403, { error: 'Admin only.' });
        }
        res.setHeader('set-cookie', `session=${encodeURIComponent(makeSession())}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${7 * 86400}`);
        return send(res, 200, { ok: true, admin: user.first_name || user.id });
      }
      if (!validSession(req.headers.cookie)) return send(res, 401, { error: 'Login required.' });

      if (url.pathname === '/api/state') {
        return send(res, 200, { channels: db.channels(), drafts: db.listDrafts(30), botConfigured: Boolean(tg), auto: getAuto(db), postsSent: db.sentCount() });
      }
      if (url.pathname === '/api/auto' && req.method === 'POST') {
        const { enabled, count, periodHours } = await readBody(req);
        const auto = setAuto(db, { enabled: Boolean(enabled), count, periodHours });
        return send(res, 200, { auto });
      }
      if (url.pathname === '/api/fetch' && req.method === 'POST') {
        const products = await fetchProducts(config);
        const { draft } = createDraftFromProducts(db, config, products, 'store-api', { includeDeposits: true });
        return send(res, 201, { draft, skipped: [] });
      }
      if (url.pathname === '/api/drafts' && req.method === 'POST') {
        const { text } = await readBody(req);
        const { draft, skipped } = createDraftFromText(db, config, text, 'web');
        return send(res, 201, { draft, skipped });
      }
      const draftMatch = url.pathname.match(/^\/api\/drafts\/([\w-]+)(\/publish|\/cancel)?$/);
      if (draftMatch) {
        const [, id, action] = draftMatch;
        if (!action && req.method === 'GET') {
          const draft = db.getDraft(id);
          return draft ? send(res, 200, { draft }) : send(res, 404, { error: 'Draft not found.' });
        }
        if (action === '/cancel' && req.method === 'POST') {
          const d = db.getDraft(id);
          if (d?.status === 'draft') db.setDraftStatus(id, 'cancelled');
          return send(res, 200, { draft: db.getDraft(id) });
        }
        if (action === '/publish' && req.method === 'POST') {
          if (!tg) return send(res, 503, { error: 'TELEGRAM_BOT_TOKEN is not set on the server.' });
          const { mode } = await readBody(req).catch(() => ({}));
          const d0 = db.getDraft(id);
          if (!d0) return send(res, 404, { error: 'Draft not found.' });
          if (d0.status === 'published') return send(res, 200, { result: { alreadyPublished: true }, draft: d0 });
          if (d0.status === 'publishing') return send(res, 409, { error: 'Already publishing.' });
          if (!db.channels(true).length) return send(res, 400, { error: 'No channel configured. Add one first.' });
          // Background: random gaps can take minutes. Poll GET draft for progress.
          publishDraft(db, tg, id, { mode, config }).catch((e) => console.error('publish failed:', e.message));
          return send(res, 202, { started: true, draft: db.getDraft(id) });
        }
      }
      const postMatch = url.pathname.match(/^\/api\/posts\/([\w-]+)$/);
      if (postMatch && req.method === 'PUT') {
        const { text } = await readBody(req);
        if (!text?.trim()) return send(res, 400, { error: 'Post text is empty.' });
        if (!db.updatePostText(postMatch[1], text)) return send(res, 404, { error: 'Post not found.' });
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/channels' && req.method === 'POST') {
        const { id } = await readBody(req);
        if (!id) return send(res, 400, { error: 'Channel ID required.' });
        if (!tg) return send(res, 503, { error: 'TELEGRAM_BOT_TOKEN is not set on the server.' });
        const chat = await tg.call('getChat', { chat_id: id });
        if (!['channel', 'supergroup'].includes(chat.type)) return send(res, 400, { error: `${id} is a ${chat.type}, not a channel.` });
        db.addChannel(chat.id, chat.title || chat.username || '');
        return send(res, 201, { channels: db.channels() });
      }
      const chMatch = url.pathname.match(/^\/api\/channels\/(.+)$/);
      if (chMatch && req.method === 'DELETE') {
        db.removeChannel(decodeURIComponent(chMatch[1]));
        return send(res, 200, { channels: db.channels() });
      }
      return send(res, 404, { error: 'Not found.' });
    } catch (e) { return send(res, 400, { error: e.message, skipped: e.skipped }); }
  });
  server.listen(config.port, config.host, () => console.log(`Web admin: http://${config.host}:${config.port}`));
  return server;
}
module.exports = { startServer };

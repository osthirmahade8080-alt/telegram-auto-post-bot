'use strict';
const { fetchProducts } = require('./productsApi');
const { formatPromoPost, formatPost, formatDepositPost, formatApiPost, generateIdentities, randomDepositAmount } = require('./generator');
const { publishDraft } = require('./publisher');

// Auto post settings live in the settings table so the Mini App admin panel
// and the in-bot panel share the same selection.
//   auto_enabled, auto_count, auto_period_hours, auto_next_at,
//   auto_last_product, auto_sent_total, auto_last_sent_at
function getAuto(db) {
  return {
    enabled: db.getSetting('auto_enabled') !== '0',
    count: Number(db.getSetting('auto_count') || 48),
    periodHours: Number(db.getSetting('auto_period_hours') || 24),
    nextAt: Number(db.getSetting('auto_next_at') || 0),
    lastProduct: db.getSetting('auto_last_product') || '',
    sentTotal: Number(db.getSetting('auto_sent_total') || 0),
    type: db.getSetting('auto_type') || 'mix',
    startedAt: Number(db.getSetting('auto_started_at') || 0),
    lastSentAt: Number(db.getSetting('auto_last_sent_at') || 0),
  };
}

// Random gap around the average so `count` posts spread over the period
// at random times (0.5x–1.5x the average gap, at least 10 seconds).
function randomGapMs(count, periodHours, random = Math.random) {
  const bdHour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', hour: 'numeric', hour12: false }));
  const nightFactor = bdHour >= 2 && bdHour < 6 ? 12 : bdHour >= 0 && bdHour < 2 ? 4 : 1; // BD rat 2-6 khub slow, majhe moddhe 2-4ta
  const avg = (periodHours * 3600 * 1000) / Math.max(1, count);
  const factor = Math.min(3, Math.max(0.05, -Math.log(1 - random())));
  return Math.max(5_000, Math.round(avg * factor * nightFactor));
}

function setAuto(db, { enabled, count, periodHours, type }) {
  const c = Math.min(1000, Math.max(1, Math.round(Number(count) || 48)));
  const p = Math.min(240, Math.max(1, Number(periodHours) || 24));
  db.setSetting('auto_enabled', enabled ? '1' : '0');
  db.setSetting('auto_count', c);
  db.setSetting('auto_period_hours', p);
  if (type) db.setSetting('auto_type', type);
  if (enabled) { db.setSetting('auto_next_at', Date.now() + randomGapMs(c, p)); db.setSetting('auto_started_at', Date.now()); db.setSetting('auto_sent_total', 0); }
  return getAuto(db);
}

function startAutoScheduler(db, tg, config) {
  if (!tg) return;
  let running = false;
  async function tick() {
    if (running) return;
    const auto = getAuto(db);
    const pendingRaw = db.getSetting('pending_purchase');
    const pendingDue = pendingRaw && auto.enabled && Date.now() >= (JSON.parse(pendingRaw).at || 0);
    if (!pendingDue && (!auto.enabled || Date.now() < auto.nextAt)) return;
    running = true;
    try {
      if (!db.channels(true).length) {
        db.setSetting('auto_next_at', Date.now() + 10 * 60 * 1000);
        console.log('Auto post: no channel yet, retry in 10 min.');
        return;
      }
      const products = await fetchProducts(config); // in-stock only
      const pool = products.length > 1
        ? products.filter((p) => p.name !== auto.lastProduct)
        : products;
      const p = pool[Math.floor(Math.random() * pool.length)];
      let item; let depositIdentity = null;
      if (pendingDue) {
        const pending = JSON.parse(pendingRaw);
        db.setSetting('pending_purchase', '');
        item = { product: p.name, price: p.price, image: p.image || null, ...pending.identity,
          text: formatPost({ product: p.name, price: p.price, method: 'Wallet', ...pending.identity }, config) };
      } else if (auto.type === 'deposit' || (auto.type === 'mix' && db.getSetting('mix_deposit') !== '0' && Math.random() < 0.15)) {
        const [identity] = generateIdentities(1, db.usedUserIds()); depositIdentity = identity;
        const amount = randomDepositAmount();
        item = { product: 'Deposit', price: amount, image: config.depositImageUrl || null, ...identity,
          text: formatDepositPost({ amount, ...identity }, config) };
      } else if (auto.type === 'api' || (auto.type === 'mix' && db.getSetting('mix_api') !== '0' && Math.random() < (Number(db.getSetting('mix_api_pct') || 25) / 100))) {
        item = { product: p.name, price: p.price, image: p.image || null, buyer: '', userId: '',
          text: formatApiPost({ product: p.name }, config) };
      } else if (auto.type === 'purchase' || (auto.type === 'mix' && db.getSetting('mix_purchase') !== '0')) {
        const [identity] = generateIdentities(1, db.usedUserIds());
        item = { product: p.name, price: p.price, image: p.image || null, ...identity,
          text: formatPost({ product: p.name, price: p.price, ...identity }, config) };
      } else {
        item = { product: p.name, price: p.price, image: p.image || null,
          buyer: '', userId: '', text: formatPromoPost(p, config) };
      }
      const draft = db.createDraft('auto', [item]);
      const r = await publishDraft(db, tg, draft.id, { mode: 'instant', config });
      db.setSetting('auto_last_product', p.name);
      db.setSetting('auto_sent_total', auto.sentTotal + (r.sent > 0 ? 1 : 0));
      db.setSetting('auto_last_sent_at', Date.now());
      if (depositIdentity && r.sent > 0 && Math.random() < 0.3) {
        const delay = (60 + Math.random() * 240) * 1000;
        db.setSetting('pending_purchase', JSON.stringify({ identity: depositIdentity, at: Date.now() + delay }));
      }
      console.log(`Auto post: ${p.name} sent=${r.sent} failed=${r.failed}`);
    } catch (e) {
      console.error('Auto post failed:', e.message);
    } finally {
      const a = getAuto(db);
      if (a.enabled && !pendingDue) db.setSetting('auto_next_at', Date.now() + randomGapMs(a.count, a.periodHours));
      running = false;
    }
  }
  setInterval(() => tick().catch(() => {}), 20 * 1000);
  setInterval(async () => {
    try {
      const now = new Date();
      const bd = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Dhaka' }));
      const today = bd.toDateString();
      if (bd.getHours() === 9 && db.getSetting('daily_report_date') !== today) {
        db.setSetting('daily_report_date', today);
        const a = getAuto(db);
        for (const adminId of config.adminIds || []) {
          await tg.sendMessage(adminId, `📊 Daily Report\nAuto: ${a.enabled ? 'ON' : 'OFF'} (${a.type})\nMot auto post geche: ${a.sentTotal}\nChannel: ${db.channels(true).length}ta ON`).catch(() => {});
        }
      }
    } catch {}
  }, 60 * 1000);
  console.log('Auto post scheduler on (checks every 20s).');
}
module.exports = { getAuto, setAuto, randomGapMs, startAutoScheduler };

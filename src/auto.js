'use strict';
const { fetchProducts } = require('./productsApi');
const { formatPromoPost } = require('./generator');
const { publishDraft } = require('./publisher');

// Auto post settings live in the settings table so the Mini App admin panel
// and the in-bot panel share the same selection.
//   auto_enabled, auto_count, auto_period_hours, auto_next_at,
//   auto_last_product, auto_sent_total, auto_last_sent_at
function getAuto(db) {
  return {
    enabled: db.getSetting('auto_enabled') === '1',
    count: Number(db.getSetting('auto_count') || 48),
    periodHours: Number(db.getSetting('auto_period_hours') || 24),
    nextAt: Number(db.getSetting('auto_next_at') || 0),
    lastProduct: db.getSetting('auto_last_product') || '',
    sentTotal: Number(db.getSetting('auto_sent_total') || 0),
    lastSentAt: Number(db.getSetting('auto_last_sent_at') || 0),
  };
}

// Random gap around the average so `count` posts spread over the period
// at random times (0.5x–1.5x the average gap, at least 10 seconds).
function randomGapMs(count, periodHours, random = Math.random) {
  const avg = (periodHours * 3600 * 1000) / Math.max(1, count);
  return Math.max(10_000, Math.round(avg * (0.5 + random())));
}

function setAuto(db, { enabled, count, periodHours }) {
  const c = Math.min(1000, Math.max(1, Math.round(Number(count) || 48)));
  const p = Math.min(240, Math.max(1, Number(periodHours) || 24));
  db.setSetting('auto_enabled', enabled ? '1' : '0');
  db.setSetting('auto_count', c);
  db.setSetting('auto_period_hours', p);
  if (enabled) db.setSetting('auto_next_at', Date.now() + randomGapMs(c, p));
  return getAuto(db);
}

function startAutoScheduler(db, tg, config) {
  if (!tg) return;
  let running = false;
  async function tick() {
    if (running) return;
    const auto = getAuto(db);
    if (!auto.enabled || Date.now() < auto.nextAt) return;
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
      const text = formatPromoPost(p, config);
      const draft = db.createDraft('auto', [{
        product: p.name, price: p.price, image: p.image || null,
        buyer: '', userId: '', text,
      }]);
      const r = await publishDraft(db, tg, draft.id, { mode: 'instant', config });
      db.setSetting('auto_last_product', p.name);
      db.setSetting('auto_sent_total', auto.sentTotal + (r.sent > 0 ? 1 : 0));
      db.setSetting('auto_last_sent_at', Date.now());
      console.log(`Auto post: ${p.name} sent=${r.sent} failed=${r.failed}`);
    } catch (e) {
      console.error('Auto post failed:', e.message);
    } finally {
      const a = getAuto(db);
      if (a.enabled) db.setSetting('auto_next_at', Date.now() + randomGapMs(a.count, a.periodHours));
      running = false;
    }
  }
  setInterval(() => tick().catch(() => {}), 20 * 1000);
  console.log('Auto post scheduler on (checks every 20s).');
}
module.exports = { getAuto, setAuto, randomGapMs, startAutoScheduler };

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseProductList } = require('../src/parser');
const { generateIdentities, formatPost } = require('../src/generator');
const { Db } = require('../src/db');
const { createDraftFromText } = require('../src/service');
const { publishDraft } = require('../src/publisher');
const config = { storeName: 'AI Tools BD | Digital Store', timezone: 'Asia/Dhaka' };

test('parses exact names and prices, reports skipped lines', () => {
  const { products, skipped } = parseProductList(
    'CapCut Pro 1M - 1.77 USDT\nChatGPT Plus 1M - 3.50 USDT\nCanva Pro 1Y - 2.50 USDT\nhello');
  assert.deepStrictEqual(products, [
    { name: 'CapCut Pro 1M', price: '1.77' },
    { name: 'ChatGPT Plus 1M', price: '3.50' },
    { name: 'Canva Pro 1Y', price: '2.50' }]);
  assert.deepStrictEqual(skipped, ['hello']);
});

test('identities are unique', () => {
  const ids = generateIdentities(50, new Set(['123456']));
  assert.strictEqual(new Set(ids.map((i) => i.userId)).size, 50);
  assert.strictEqual(new Set(ids.map((i) => i.buyer)).size, 50);
  assert.ok(!ids.some((i) => i.userId === '123456'));
});

test('post keeps exact product/price and labels itself a sample', () => {
  const text = formatPost({ product: 'CapCut Pro 1M', price: '1.77', buyer: 'Arif•••', userId: '123456' }, config);
  assert.match(text, /Product: CapCut Pro 1M/);
  assert.match(text, /Total: 1\.77 USDT/);
  assert.match(text, /fictional buyer, not a real transaction/);
  assert.match(text, /Buy: https:\/\/t\.me\/AIToolsBDStoreBot/);
});

test('publish sends once per channel, retry does not duplicate', async () => {
  const db = new Db(':memory:');
  db.addChannel('-1001', 'Chan');
  const { draft } = createDraftFromText(db, config, 'A - 1.00 USDT\nB - 2.00 USDT', 'test');
  let calls = 0;
  const tg = { sendMessage: async () => ({ message_id: ++calls }) };
  const r1 = await publishDraft(db, tg, draft.id, { mode: 'instant' });
  assert.strictEqual(r1.sent, 2); assert.strictEqual(r1.status, 'published');
  const r2 = await publishDraft(db, tg, draft.id, { mode: 'instant' });
  assert.strictEqual(r2.alreadyPublished, true); assert.strictEqual(calls, 2);
});

test('failed deliveries are recorded and retry fills only gaps', async () => {
  const db = new Db(':memory:');
  db.addChannel('-1001', 'Chan');
  const { draft } = createDraftFromText(db, config, 'A - 1.00 USDT\nB - 2.00 USDT', 'test');
  let fail = true, sent = 0;
  const tg = { sendMessage: async (id, text) => {
    if (fail && text.includes('Product: B')) throw new Error('bot is not admin');
    return { message_id: ++sent };
  } };
  const r1 = await publishDraft(db, tg, draft.id, { mode: 'instant' });
  assert.strictEqual(r1.sent, 1); assert.strictEqual(r1.failed, 1); assert.strictEqual(r1.status, 'partial');
  fail = false;
  const r2 = await publishDraft(db, tg, draft.id, { mode: 'instant' });
  assert.strictEqual(r2.sent, 1); assert.strictEqual(r2.skipped, 1); assert.strictEqual(r2.status, 'published');
});

test('random mode waits a random 30s-5min gap between posts, not all at once', async () => {
  const db = new Db(':memory:');
  db.addChannel('-1001', 'Chan');
  const { draft } = createDraftFromText(db, config, 'A - 1.00 USDT\nB - 2.00 USDT\nC - 3.00 USDT', 'test');
  const waits = [];
  const tg = { sendMessage: async () => ({ message_id: 1 }) };
  const r = await publishDraft(db, tg, draft.id, {
    mode: 'random', config: { delayMinSeconds: 30, delayMaxSeconds: 300 },
    sleepFn: async (ms) => { if (ms > 1000) waits.push(ms); },
  });
  assert.strictEqual(r.sent, 3);
  assert.strictEqual(waits.length, 2); // gap before post 2 and 3, none before first
  for (const w of waits) assert.ok(w >= 30_000 && w <= 300_000, `wait ${w}ms in range`);
});

test('user ID is masked in the post', () => {
  const { maskUserId } = require('../src/generator');
  assert.strictEqual(maskUserId('868612345'), '8686•••');
  const text = formatPost({ product: 'A', price: '1.00', buyer: 'Ar•••', userId: '868612345' }, config);
  assert.match(text, /ID: 8686•••/);
  assert.ok(!text.includes('868612345'));
});

test('extracts products from store API shapes, skips out-of-stock', () => {
  const { extractProducts } = require('../src/productsApi');
  assert.deepStrictEqual(
    extractProducts({ ok: true, products: [
      { name: 'CapCut Pro 1M', price: 1.77 },
      { title: 'Canva Pro 1Y', usdt_price: '2.50', stock: 0 },
      { product_name: 'ChatGPT Plus 1M', price: '3.50', in_stock: true },
    ] }),
    [{ name: 'CapCut Pro 1M', price: '1.77', image: null, stock: null, discountLabel: '' }, { name: 'ChatGPT Plus 1M', price: '3.50', image: null, stock: null, discountLabel: '' }]);
});

test('deposit posts: random amount, masked identity, mixed into fetch draft', () => {
  const { formatDepositPost, randomDepositAmount } = require('../src/generator');
  const { createDraftFromProducts } = require('../src/service');
  assert.match(randomDepositAmount(), /^\d+\.\d{2}$/);
  const text = formatDepositPost({ amount: '10.00', buyer: 'Ir•••', userId: '868612345' }, config);
  assert.match(text, /New Deposit Completed!/);
  assert.match(text, /User: Ir••• \(ID: 8686•••\)/);
  assert.match(text, /Total: 10\.00 USDT/);
  const db = new Db(':memory:');
  const products = Array.from({ length: 9 }, (_, i) => ({ name: `P${i}`, price: '1.00', image: null }));
  const { draft } = createDraftFromProducts(db, { ...config, depositRatio: 0.33, depositImageUrl: 'https://x/logo' },
    products, 'test', { includeDeposits: true });
  assert.strictEqual(draft.posts.length, 12); // 9 purchases + 3 deposits
  assert.strictEqual(draft.posts.filter((p) => p.product === 'Deposit').length, 3);
  // Same name deposits first, then buys: deposit IDs are buyer IDs, earlier in order.
  const buys = draft.posts.filter((p) => p.product !== 'Deposit');
  for (const dep of draft.posts.filter((p) => p.product === 'Deposit')) {
    const buy = buys.find((p) => p.user_id === dep.user_id);
    assert.ok(buy, 'deposit name also buys');
    assert.strictEqual(buy.buyer, dep.buyer);
    assert.ok(dep.idx < buy.idx, 'deposit before buy');
  }
});

test('auto promo post and random gap follow selected rate', () => {
  const { formatPromoPost } = require('../src/generator');
  const { randomGapMs, getAuto, setAuto } = require('../src/auto');
  const text = formatPromoPost({ name: 'CapCut Pro 1M', price: '1.77', stock: 9, discountLabel: '-11% OFF' }, config);
  assert.match(text, /CapCut Pro 1M/);
  assert.match(text, /Price: 1\.77 USDT \(-11% OFF\)/);
  assert.match(text, /Stock: 9 available/);
  // 48 posts / 24h = 30 min average; random gap is 0.5x–1.5x of that.
  assert.strictEqual(randomGapMs(48, 24, () => 0), 15 * 60 * 1000);
  assert.strictEqual(randomGapMs(48, 24, () => 1), 45 * 60 * 1000);
  const db = new Db(':memory:');
  const a = setAuto(db, { enabled: true, count: 90, periodHours: 72 });
  assert.strictEqual(a.enabled, true);
  assert.strictEqual(getAuto(db).count, 90);
  assert.ok(a.nextAt > Date.now());
});

'use strict';
const crypto = require('node:crypto');
const { parseProductList } = require('./parser');
const { generateIdentities, formatPost, formatDepositPost, randomDepositAmount } = require('./generator');

function createDraftFromProducts(db, config, products, source, { includeDeposits = false, depositCount = null } = {}) {
  products = [...products];
  if (!products.length && !depositCount) throw new Error('No products detected.');
  if (products.length > 200) throw new Error('Too many products in one list (max 200).');
  // Random product order: posts do not follow the list order.
  for (let i = products.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [products[i], products[j]] = [products[j], products[i]];
  }
  const deposits = depositCount ?? (includeDeposits ? Math.round(products.length * (config.depositRatio ?? 0.33)) : 0);
  const identities = generateIdentities(products.length + deposits, db.usedUserIds());
  const items = products.map((p, i) => ({
    product: p.name, price: p.price, image: p.image || null, ...identities[i],
    text: formatPost({ product: p.name, price: p.price, ...identities[i] }, config),
  }));
  for (let d = 0; d < deposits; d++) {
    const identity = identities[products.length + d];
    const amount = randomDepositAmount();
    items.push({
      product: 'Deposit', price: amount, image: config.depositImageUrl || null, ...identity,
      text: formatDepositPost({ amount, ...identity }, config),
    });
  }
  // Shuffle purchases + deposits together: random order, random positions.
  for (let i = items.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return { draft: db.createDraft(source, items), skipped: [] };
}

function createDraftFromText(db, config, text, source) {
  const { products, skipped } = parseProductList(text);
  if (!products.length) {
    const err = new Error('No products detected. Use one per line, e.g. "CapCut Pro 1M - 1.77 USDT".');
    err.skipped = skipped; throw err;
  }
  const r = createDraftFromProducts(db, config, products, source);
  return { draft: r.draft, skipped };
}
function createDepositDraft(db, config, count = 10) {
  return createDraftFromProducts(db, config, [], 'deposit', { depositCount: count });
}
module.exports = { createDraftFromText, createDraftFromProducts, createDepositDraft };

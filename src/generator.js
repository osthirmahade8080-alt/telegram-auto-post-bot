'use strict';
const crypto = require('node:crypto');
const FIRST = ['Arif','Rahim','Karim','Hasan','Tanvir','Rakib','Sakib','Naim','Fahim','Imran','Shakil','Mehedi','Rifat','Sabbir','Jahid','Nusrat','Farhana','Sharmin','Priya','Anika','Mim','Tania','Ruma','Shirin','Alex','David','Michael','Sarah','Emma','Liam','Noah','Olivia','James','Sophia','Lucas','Mia','Ethan','Ava','Omar','Yusuf','Layla','Zara','Adam','Elena','Ivan','Anna','Chen','Wei','Kenji','Yuki'];
const pick = (arr) => arr[crypto.randomInt(arr.length)];

// Unique fictional identities within a batch and against `usedIds`.
function generateIdentities(count, usedIds = new Set()) {
  const out = [], names = new Set(), displays = new Set(), ids = new Set(usedIds);
  while (out.length < count) {
    let name = pick(FIRST);
    if (names.has(name)) name = `${name} ${String.fromCharCode(65 + crypto.randomInt(26))}`;
    if (names.has(name)) continue;
    let id;
    do { id = String(crypto.randomInt(100000, 1000000000)); } while (ids.has(id));
    names.add(name); ids.add(id);
    // Masked display like Ir•••; widen if that prefix is already used in batch.
    let display = `${name.slice(0, 2)}•••`;
    if (displays.has(display)) display = `${name.slice(0, 3)}•••`;
    if (displays.has(display)) display = `${name}•••`;
    displays.add(display);
    out.push({ buyer: display, userId: id });
  }
  return out;
}

// 868612345 -> 8686••• (unique internally, masked in the post)
const maskUserId = (id) => `${String(id).slice(0, 4)}•••`;

function formatPost({ product, price, buyer, userId }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  return [
    '🎉 New Purchase Completed!',
    `👤 Buyer: ${buyer} (ID: ${maskUserId(userId)})`,
    `🛍 Product: ${product}`,
    `💰 Total: ${price} USDT`,
    '💳 Method: Binance Pay',
    '⚡ Instant Delivery 24/7',
    `🛒 Buy: ${buyUrl}`,
    'ℹ️ Sample demo — fictional buyer, not a real transaction.',
  ].join('\n');
}
const DEPOSIT_AMOUNTS = [1, 2, 3, 5, 5, 10, 10, 15, 20, 25, 30, 50, 100];
const randomDepositAmount = () => {
  const base = DEPOSIT_AMOUNTS[crypto.randomInt(DEPOSIT_AMOUNTS.length)];
  const cents = [0, 0, 0, 50][crypto.randomInt(4)];
  return (base + cents / 100).toFixed(2);
};

function formatDepositPost({ amount, buyer, userId }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  return [
    '💰 New Deposit Completed!',
    `👤 User: ${buyer} (ID: ${maskUserId(userId)})`,
    `💰 Total: ${amount} USDT`,
    '💳 Method: Binance Pay',
    '⚡ Instant Delivery 24/7',
    `🛒 Buy: ${buyUrl}`,
    'ℹ️ Sample demo — fictional user, not a real transaction.',
  ].join('\n');
}
// Real product promo post (no buyer): used by the auto scheduler.
function formatPromoPost({ name, price, stock, discountLabel }, { buyUrl = 'https://t.me/AIToolsBDStoreBot' } = {}) {
  const lines = [
    `🔥 ${name}`,
    `💰 Price: ${price} USDT${discountLabel ? ` (${discountLabel})` : ''}`,
  ];
  if (typeof stock === 'number' && stock > 0) lines.push(`📦 Stock: ${stock} available`);
  lines.push('⚡ Instant Delivery 24/7', `🛒 Buy: ${buyUrl}`);
  return lines.join('\n');
}
module.exports = { generateIdentities, formatPost, formatDepositPost, formatPromoPost, randomDepositAmount, maskUserId };

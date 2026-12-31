'use strict';
// Parses lines like:
//   CapCut Pro 1M - 1.77 USDT
//   ChatGPT Plus 1M: 3.50
//   Canva Pro 1Y | $2.50
// Product name and price are kept exactly as written (only outer
// whitespace / list numbering is removed). Nothing is invented.
function parseProductList(text) {
  const products = [];
  const skipped = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^(?:[-*•]|\d+[.)])\s+/, '');
    if (!line) continue;
    let m = line.match(/^(.+?)\s*(?:-|–|—|:|\|)\s*\$?\s*(\d+(?:[.,]\d+)?)\s*(?:USDT|USD|\$)?$/i)
      || line.match(/^(.+?)\s+\$?\s*(\d+(?:[.,]\d+)?)\s*(?:USDT|USD|\$)$/i);
    if (!m || !m[1].trim()) { skipped.push(raw.trim()); continue; }
    products.push({ name: m[1].trim(), price: m[2] });
  }
  return { products, skipped };
}
module.exports = { parseProductList };

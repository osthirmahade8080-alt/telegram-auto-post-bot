'use strict';
// Fetches the product list from the store API (POST-only endpoint).
// Exact name/price values are preserved as strings; nothing is invented.
function extractProducts(data) {
  const arr = Array.isArray(data) ? data
    : data?.products || data?.data?.products || data?.data || data?.items || data?.result || [];
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    // Skip clearly unavailable items when the API says so.
    const status = String(item.status ?? item.stock_status ?? '').toLowerCase();
    if (item.in_stock === false || item.available === false || item.active === false) continue;
    if (['out_of_stock', 'out of stock', 'inactive', 'disabled', 'hidden'].includes(status)) continue;
    if (typeof item.stock === 'number' && item.stock <= 0) continue;
    const name = item.name ?? item.title ?? item.product_name ?? item.product;
    const price = item.price_usdt ?? item.price ?? item.usdt_price ?? item.amount ?? item.cost ?? item.sale_price;
    if (name == null || price == null || String(name).trim() === '') continue;
    let image = item.image || item.image_url || null;
    if (image && image.startsWith('/')) {
      try { image = new URL(image, 'https://aitoolsbddigitalstore.vercel.app').href; } catch { image = null; }
    }
    out.push({
      name: String(name).trim(), price: String(price).trim(), image,
      stock: typeof item.stock === 'number' ? item.stock : null,
      discountLabel: item.discount_label || '',
    });
  }
  return out;
}

async function fetchProducts(config, fetchFn = fetch) {
  const url = config.productsApiUrl;
  if (!url) throw new Error('PRODUCTS_API_URL is not set.');
  let body = {};
  if (config.productsApiBody) {
    try { body = JSON.parse(config.productsApiBody); }
    catch { throw new Error('PRODUCTS_API_BODY is not valid JSON.'); }
  }
  let res;
  try {
    res = await fetchFn(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(config.productsApiKey ? { authorization: `Bearer ${config.productsApiKey}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch (e) { throw new Error(`Products API unreachable: ${e.message}`); }
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok === false) {
    throw new Error(`Products API error (HTTP ${res.status}): ${data?.message || data?.error || 'unknown'}`);
  }
  const products = extractProducts(data);
  if (!products.length) throw new Error('Products API returned no usable products (name + price).');
  return products;
}
module.exports = { fetchProducts, extractProducts };

// Seed a bootstrapped shop via the admin API from fixtures/catalog.json (synthetic data only):
// products, collections, shipping zones + rates, tax rates, discount codes, gift cards.
// The last line is a summary for `just demo` (gift card codes are shown once, at issue).
// Usage: API_URL=http://127.0.0.1:8080 node e2e/seed.ts [fixture.json]   (Node ≥ 22.18 strips types; tsx also works)
// Owner password: CRK_OWNER_PASSWORD (the demo's generated one), else the fixture's (e2e only).
// Waits for /healthz; skips if the fixture's first product already exists (idempotent for the demo).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = process.env.API_URL ?? 'http://127.0.0.1:8080';
const API = BASE + '/admin/api/v1';
const file = process.argv[2] ?? fileURLToPath(new URL('./fixtures/catalog.json', import.meta.url));
const fx = JSON.parse(readFileSync(file, 'utf8'));

let token = '';
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return (text ? JSON.parse(text) : null) as T;
}

for (let i = 0; ; i++) {
  const up = await fetch(BASE + '/healthz').then((r) => r.ok, () => false);
  if (up) break;
  if (i >= 120) throw new Error(`API not healthy at ${BASE}`);
  await new Promise((r) => setTimeout(r, 500));
}
const first = await fetch(`${BASE}/storefront/api/v1/products/${fx.products[0].handle}`, {
  headers: { 'x-shop-domain': fx.shop.domain },
});
if (first.ok) {
  console.log(`already seeded (${fx.products[0].handle} exists)`);
  process.exit(0);
}

({ token } = await call<{ token: string }>('POST', '/auth/login', {
  shop: fx.shop.handle,
  email: fx.owner.email,
  password: process.env.CRK_OWNER_PASSWORD || fx.owner.password,
}));

const ids = new Map<string, string>();
for (const p of fx.products) {
  const created = await call<{ id: string; handle: string }>('POST', '/products', p);
  ids.set(p.handle, created.id);
  console.log(`product ${created.handle} ${created.id}`);
}
for (const c of fx.collections) {
  const { products, ...input } = c;
  const created = await call<{ id: string }>('POST', '/collections', input);
  await call('PUT', `/collections/${created.id}/products`, {
    product_ids: (products as string[]).map((h) => ids.get(h)),
  });
  console.log(`collection ${c.handle} ${created.id} (${products.length} products)`);
}
for (const z of fx.shipping_zones ?? []) {
  const { rates, ...input } = z;
  const zone = await call<{ id: string }>('POST', '/shipping_zones', input);
  for (const r of rates as object[]) await call('POST', '/shipping_rates', { zone_id: zone.id, ...r });
  console.log(`shipping zone ${z.name} ${zone.id} (${rates.length} rates)`);
}
for (const t of fx.tax_rates ?? []) {
  await call('POST', '/tax_rates', t);
  console.log(`tax rate ${t.name} ${t.rate_bps}bps`);
}
const codes: string[] = [];
for (const d of fx.discount_codes ?? []) {
  await call('POST', '/discount_codes', d);
  console.log(`discount code ${d.code}`);
  codes.push(`discount ${d.code}`);
}
for (const g of fx.gift_cards ?? []) {
  const card = await call<{ code: string }>('POST', '/gift_cards', g);
  const amount = `${fx.shop.currency} ${(g.initial_minor / 100).toFixed(2)}`;
  console.log(`gift card ${card.code} (${amount})`);
  codes.push(`gift card ${card.code} (${amount})`);
}
console.log(`seeded ${fx.products.length} products${codes.map((c) => ` · ${c}`).join('')}`);

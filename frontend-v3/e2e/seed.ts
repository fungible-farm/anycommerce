// Seed a bootstrapped shop via the admin API from fixtures/catalog.json (synthetic data only):
// products, collections, shipping zones + rates, tax rates.
// Usage: API_URL=http://127.0.0.1:8080 tsx e2e/seed.ts [fixture.json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = (process.env.API_URL ?? 'http://127.0.0.1:8080') + '/admin/api/v1';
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

({ token } = await call<{ token: string }>('POST', '/auth/login', {
  shop: fx.shop.handle,
  email: fx.owner.email,
  password: fx.owner.password,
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

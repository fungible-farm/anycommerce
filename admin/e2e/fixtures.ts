// Shared setup: a mock Entra issuer whose next sign-in is `idp.person`, orders placed through the storefront
// API, and a page that fails the test when it talks to anyone but the app and the issuer.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { test as base, expect, type Page } from '@playwright/test';
import { OAuth2Server } from 'oauth2-mock-server';
import type { components } from '../src/api/schema';

type Schemas = components['schemas'];

export const shop = JSON.parse(readFileSync(fileURLToPath(new URL('../../frontend-v3/e2e/fixtures/catalog.json', import.meta.url)), 'utf8'));
const API = process.env.API_URL ?? 'http://127.0.0.1:8080';
const KEY = fileURLToPath(new URL('../../.e2e/idp-key.json', import.meta.url)); // gitignored, test-only
const IDP_PORT = Number(process.env.E2E_IDP_PORT ?? 9400);

export interface Person {
  email: string;
  /** Entra app role, or none. */
  role?: 'Commerce.Owner' | 'Commerce.Admin' | 'Commerce.Staff';
}

class Idp {
  person: Person = { email: 'nobody@corp.test' };
  readonly server = new OAuth2Server();
  async start() {
    // one key per checkout: the backend caches the issuer's keys, and Playwright restarts workers after a failure
    const { keys } = this.server.issuer;
    if (existsSync(KEY)) await keys.add(JSON.parse(readFileSync(KEY, 'utf8')));
    else {
      await keys.generate('RS256');
      mkdirSync(dirname(KEY), { recursive: true });
      writeFileSync(KEY, JSON.stringify(keys.toJSON(true)[0]), { mode: 0o600 });
    }
    await this.server.start(IDP_PORT, 'localhost');
    this.server.service.on('beforeTokenSigning', (t: { payload: Record<string, unknown> }) => {
      const { email, role } = this.person;
      Object.assign(t.payload, {
        aud: 'commercerack-admin', sub: email, oid: `oid-${email}`, tid: 'e2e', preferred_username: email, name: email,
        roles: role ? [role] : [],
      });
    });
  }
}

export const test = base.extend<{ signIn: (p: Person) => Promise<void> }, { idp: Idp }>({
  idp: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const idp = new Idp();
      await idp.start();
      await use(idp);
      await idp.server.stop();
    },
    { scope: 'worker' },
  ],
  page: async ({ page }, use) => {
    const strangers: string[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.protocol.startsWith('http') && !['localhost', '127.0.0.1'].includes(u.hostname)) strangers.push(r.url());
    });
    await use(page);
    expect(strangers, 'requests to third parties').toEqual([]);
  },
  signIn: async ({ page, idp }, use) => {
    await use(async (p) => {
      idp.person = p;
      await page.goto('/admin/');
      await page.getByTestId('admin-sso').click();
      // a page.goto before this point would cancel the sign-in
      if (p.role) await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    });
  },
});
export { expect };

/** WCAG 2.2 A + AA on the page as it stands. */
export async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([]);
}

async function call<T>(path: string, body?: unknown, method = 'POST'): Promise<T> {
  const r = await fetch(`${API}/storefront/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-shop-domain': shop.shop.domain },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

/** The storefront API, as a shopper's browser calls it. Throws on anything but success. */
export const storefront = <T>(method: string, path: string, body?: unknown) => call<T>(path, body, method);

/** From wherever the page is to the order list. */
export const openOrders = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Orders' }).click();

/** A guest order, as the storefront places it. */
export async function placeOrder(email = 'shopper@example.com', quantity = 1): Promise<{ id: string; number: number }> {
  const product = await call<{ variants: { id: string }[] }>(`/products/${shop.products[0].handle}`, undefined, 'GET');
  const cart = await call<{ id: string }>('/carts');
  await call(`/carts/${cart.id}/lines`, { variant_id: product.variants[0]!.id, quantity });
  await call(`/carts/${cart.id}`, {
    email,
    shipping_address: { first_name: 'Ada', last_name: 'Lovelace', line1: '1 Main St', city: 'Springfield', region: 'IL', postal_code: '62701', country: 'US' },
  }, 'PATCH');
  const rates = await call<Schemas['RateQuote'][]>(`/carts/${cart.id}/shipping_rates`, undefined, 'GET');
  await call(`/carts/${cart.id}`, { shipping_rate_id: rates[0]!.rate_id }, 'PATCH');
  return call(`/carts/${cart.id}/checkout`);
}

/** Puts `available` of what `placeOrder` orders on the shelf. */
export async function stock(page: Page, available: number) {
  const product = await call<{ variants: { id: string }[] }>(`/products/${shop.products[0].handle}`, undefined, 'GET');
  expect(await direct(page, 'PUT', `/variants/${product.variants[0]!.id}/inventory`, { available })).toBe(200);
}

/** Records an offline payment, as staff with the admin role would. */
export async function payOffline(page: Page, id: string, amount_minor: number) {
  expect(await direct(page, 'POST', `/orders/${id}/transactions`, { event: { type: 'captured', amount_minor }, reference: 'bank' })).toBe(200);
}

/** Status of a direct admin API call with the page's own session. */
export const direct = (page: Page, method: string, path: string, data?: unknown) =>
  page.evaluate(
    async ([m, p, d]) =>
      (
        await fetch(`/admin/api/v1${p}`, {
          method: m as string,
          headers: { authorization: `Bearer ${sessionStorage.getItem('staff-token')}`, 'content-type': 'application/json' },
          body: d === undefined ? undefined : JSON.stringify(d),
        })
      ).status,
    [method, path, data] as const,
  );

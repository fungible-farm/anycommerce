import { describe, it, expect, vi } from 'vitest';
import { ApiClient, ApiError } from '@/api';

type Call = { url: string; init: RequestInit };

function mockFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return new Response(status === 204 ? null : JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

const header = (c: Call, name: string) => new Headers(c.init.headers).get(name);

describe('ApiClient (REST storefront)', () => {
  it('productGet → GET /products/{handle} with X-Shop-Domain', async () => {
    const { fn, calls } = mockFetch(200, { handle: 'tee', variants: [] });
    const api = new ApiClient({ baseUrl: '/storefront/api/v1', shopDomain: 'shop.test', fetch: fn });
    const p = await api.productGet('tee');
    expect(p.handle).toBe('tee');
    expect(calls[0]!.url).toBe('/storefront/api/v1/products/tee');
    expect(calls[0]!.init.method ?? 'GET').toBe('GET');
    expect(header(calls[0]!, 'X-Shop-Domain')).toBe('shop.test');
  });

  it('url-encodes handles', async () => {
    const { fn, calls } = mockFetch(200, {});
    await new ApiClient({ fetch: fn }).productGet('a b/c');
    expect(calls[0]!.url).toBe('/storefront/api/v1/products/a%20b%2Fc');
  });

  it('defaults shop domain to localhost', async () => {
    const { fn, calls } = mockFetch(200, []);
    await new ApiClient({ fetch: fn }).categoryList();
    expect(header(calls[0]!, 'X-Shop-Domain')).toBe('localhost');
  });

  it('categoryList() → GET /collections; categoryList(h) → GET /collections/{h}', async () => {
    const { fn, calls } = mockFetch(200, []);
    const api = new ApiClient({ fetch: fn });
    await api.categoryList();
    await api.categoryList('summer');
    expect(calls.map((c) => c.url)).toEqual([
      '/storefront/api/v1/collections',
      '/storefront/api/v1/collections/summer',
    ]);
  });

  it('productList passes collection/q/limit as query params', async () => {
    const { fn, calls } = mockFetch(200, { items: [], next: null });
    await new ApiClient({ fetch: fn }).productList({ collection: 'summer', limit: 10 });
    expect(calls[0]!.url).toBe('/storefront/api/v1/products?collection=summer&limit=10');
  });

  it('publicSearch → GET /products?q= and returns items', async () => {
    const { fn, calls } = mockFetch(200, { items: [{ handle: 'tee' }], next: null });
    const items = await new ApiClient({ fetch: fn }).publicSearch('te e');
    expect(calls[0]!.url).toBe('/storefront/api/v1/products?q=te+e');
    expect(items).toEqual([{ handle: 'tee' }]);
  });

  it('cartCreate → POST /carts', async () => {
    const { fn, calls } = mockFetch(201, { id: 'c1', lines: [] });
    const cart = await new ApiClient({ fetch: fn }).cartCreate();
    expect(cart.id).toBe('c1');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts');
    expect(calls[0]!.init.method).toBe('POST');
  });

  it('cartDetail → GET /carts/{id}', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    await new ApiClient({ fetch: fn }).cartDetail('c1');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1');
  });

  it('cartItemAppend → POST /carts/{id}/lines {variant_id, quantity}', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    await new ApiClient({ fetch: fn }).cartItemAppend('c1', 'v1', 2);
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/lines');
    expect(calls[0]!.init.method).toBe('POST');
    expect(header(calls[0]!, 'Content-Type')).toBe('application/json');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ variant_id: 'v1', quantity: 2 });
  });

  it('maps error envelope to ApiError with status + code', async () => {
    const { fn } = mockFetch(404, { error: { code: 'not_found', message: 'not found' } });
    const err = await new ApiClient({ fetch: fn }).productGet('nope').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(404);
    expect(err.code).toBe('not_found');
    expect(err.isNotFound).toBe(true);
  });

  it('non-JSON error bodies still become ApiError', async () => {
    const fn = vi.fn(async () => new Response('bad gateway', { status: 502 })) as unknown as typeof fetch;
    const err = await new ApiClient({ fetch: fn }).cartDetail('x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
    expect(err.code).toBe('http_502');
  });

  it('collectionGet → GET /collections/{h} with embedded products (single call)', async () => {
    const { fn, calls } = mockFetch(200, { handle: 'dog-gear', products: [{ handle: 'tee' }], products_next: null });
    const c = await new ApiClient({ fetch: fn }).collectionGet('dog-gear');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('/storefront/api/v1/collections/dog-gear');
    expect(c.products).toEqual([{ handle: 'tee' }]);
  });

  it('cartLineSet → PATCH /carts/{id}/lines/{variant} {quantity}', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    await new ApiClient({ fetch: fn }).cartLineSet('c1', 'v1', 0);
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/lines/v1');
    expect(calls[0]!.init.method).toBe('PATCH');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ quantity: 0 });
  });

  it('cartUpdate → PATCH /carts/{id} with only the given fields', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    await new ApiClient({ fetch: fn }).cartUpdate('c1', { email: 'a@b.co' });
    expect(calls[0]!.init.method).toBe('PATCH');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ email: 'a@b.co' });
  });

  it('shippingRates → GET /carts/{id}/shipping_rates', async () => {
    const rates = [{ rate_id: 'r1', name: 'Standard', price: { amount_minor: 500, currency: 'USD' } }];
    const { fn, calls } = mockFetch(200, rates);
    expect(await new ApiClient({ fetch: fn }).shippingRates('c1')).toEqual(rates);
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/shipping_rates');
  });

  it('checkout → POST /carts/{id}/checkout returns the order', async () => {
    const { fn, calls } = mockFetch(201, { id: 'o1', number: 1001 });
    const o = await new ApiClient({ fetch: fn }).checkout('c1');
    expect(o.number).toBe(1001);
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/checkout');
  });

  it('cartOrder → GET /carts/{id}/order', async () => {
    const { fn, calls } = mockFetch(200, { id: 'o1' });
    await new ApiClient({ fetch: fn }).cartOrder('c1');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/order');
  });

  it('paymentIntent → POST /payments/intents {order_id, cart_id}', async () => {
    const { fn, calls } = mockFetch(201, { client_secret: 'pi_1_secret' });
    const r = await new ApiClient({ fetch: fn }).paymentIntent('o1', 'c1');
    expect(r.client_secret).toBe('pi_1_secret');
    expect(calls[0]!.url).toBe('/storefront/api/v1/payments/intents');
    // guests prove ownership with the cart id (backend 404s an order id alone)
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ order_id: 'o1', cart_id: 'c1' });
  });

  it('paymentIntent without a cart id sends only order_id (signed-in customer)', async () => {
    const { fn, calls } = mockFetch(201, { client_secret: 'pi_1_secret' });
    await new ApiClient({ fetch: fn }).paymentIntent('o1');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ order_id: 'o1' });
  });

  it('discount codes: POST /carts/{id}/discount_codes {code}, DELETE …/discount_codes/{code}', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    const api = new ApiClient({ fetch: fn });
    await api.cartDiscountApply('c1', 'WELCOME10');
    await api.cartDiscountRemove('c1', 'WELCOME 10');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/discount_codes');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ code: 'WELCOME10' });
    expect(calls[1]!.url).toBe('/storefront/api/v1/carts/c1/discount_codes/WELCOME%2010');
    expect(calls[1]!.init.method).toBe('DELETE');
  });

  it('gift cards: POST /carts/{id}/gift_cards {code}, DELETE …/gift_cards/{gift_card_id}', async () => {
    const { fn, calls } = mockFetch(200, { id: 'c1' });
    const api = new ApiClient({ fetch: fn });
    await api.cartGiftCardApply('c1', 'ABCD-EFGH');
    await api.cartGiftCardRemove('c1', 'g1');
    expect(calls[0]!.url).toBe('/storefront/api/v1/carts/c1/gift_cards');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ code: 'ABCD-EFGH' });
    expect(calls[1]!.url).toBe('/storefront/api/v1/carts/c1/gift_cards/g1');
    expect(calls[1]!.init.method).toBe('DELETE');
  });
});

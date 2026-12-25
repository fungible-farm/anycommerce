// REST client for the CommerceRack storefront API (/storefront/api/v1).
// Tenant is selected by X-Shop-Domain (VITE_SHOP_DOMAIN, default "localhost").
import { getAccessToken } from '@/auth';
import type {
  Cart,
  CustomerProfile,
  CartPatch,
  Collection,
  CollectionDetail,
  Order,
  Page,
  PaymentIntent,
  PaypalCapture,
  PaypalOrder,
  Product,
  ProductQuery,
  ShippingRate,
} from '@/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
  get isNotFound(): boolean {
    return this.status === 404;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  shopDomain?: string;
  fetch?: typeof fetch;
  /** Bearer for signed-in customers (the Zitadel access token); `null` = anonymous. */
  token?: () => string | null;
}

const seg = encodeURIComponent;

export class ApiClient {
  private readonly baseUrl: string;
  private readonly shopDomain: string;
  private readonly fetchFn: typeof fetch;
  private readonly token: () => string | null;

  constructor(opts: ApiClientOptions = {}) {
    this.token = opts.token ?? (() => null);
    this.baseUrl = opts.baseUrl ?? '/storefront/api/v1';
    this.shopDomain = opts.shopDomain ?? 'localhost';
    this.fetchFn = opts.fetch ?? ((...a) => globalThis.fetch(...a));
  }

  protected async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Shop-Domain': this.shopDomain,
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const t = this.token();
    if (t) headers.Authorization = `Bearer ${t}`;
    const res = await this.fetchFn(this.baseUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
      throw new ApiError(res.status, e?.code ?? `http_${res.status}`, e?.message ?? (text || res.statusText));
    }
    return data as T;
  }

  /** The signed-in customer (401 when anonymous). */
  me(): Promise<CustomerProfile> {
    return this.request('GET', '/customers/me');
  }

  productGet(handle: string): Promise<Product> {
    return this.request('GET', `/products/${seg(handle)}`);
  }

  productList(q: ProductQuery = {}): Promise<Page<Product>> {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
    const qs = p.toString();
    return this.request('GET', `/products${qs ? `?${qs}` : ''}`);
  }

  categoryList(): Promise<Collection[]>;
  categoryList(handle: string): Promise<CollectionDetail>;
  categoryList(handle?: string): Promise<Collection[] | CollectionDetail> {
    return handle ? this.collectionGet(handle) : this.request('GET', '/collections');
  }

  /** Collection + first page of its products (`products_next` → `/products?collection=&after=`). */
  collectionGet(handle: string, limit?: number): Promise<CollectionDetail> {
    return this.request('GET', `/collections/${seg(handle)}${limit ? `?limit=${limit}` : ''}`);
  }

  async publicSearch(query: string): Promise<Product[]> {
    return (await this.productList({ q: query })).items;
  }

  cartCreate(): Promise<Cart> {
    return this.request('POST', '/carts');
  }

  cartDetail(cartId: string): Promise<Cart> {
    return this.request('GET', `/carts/${seg(cartId)}`);
  }

  cartItemAppend(cartId: string, variantId: string, quantity: number): Promise<Cart> {
    return this.request('POST', `/carts/${seg(cartId)}/lines`, { variant_id: variantId, quantity });
  }

  /** Set a line's quantity; 0 removes it. */
  cartLineSet(cartId: string, variantId: string, quantity: number): Promise<Cart> {
    return this.request('PATCH', `/carts/${seg(cartId)}/lines/${seg(variantId)}`, { quantity });
  }

  /** Apply a discount code (one per cart, replaces; case-insensitive). 422 with the reason if it does not apply. */
  cartDiscountApply(cartId: string, code: string): Promise<Cart> {
    return this.request('POST', `/carts/${seg(cartId)}/discount_codes`, { code });
  }

  cartDiscountRemove(cartId: string, code: string): Promise<Cart> {
    return this.request('DELETE', `/carts/${seg(cartId)}/discount_codes/${seg(code)}`);
  }

  /** Apply a gift card by code (tender: reduces `totals.due`, debited at checkout). 422 if unknown/empty. */
  cartGiftCardApply(cartId: string, code: string): Promise<Cart> {
    return this.request('POST', `/carts/${seg(cartId)}/gift_cards`, { code });
  }

  cartGiftCardRemove(cartId: string, giftCardId: string): Promise<Cart> {
    return this.request('DELETE', `/carts/${seg(cartId)}/gift_cards/${seg(giftCardId)}`);
  }

  cartUpdate(cartId: string, patch: CartPatch): Promise<Cart> {
    return this.request('PATCH', `/carts/${seg(cartId)}`, patch);
  }

  /** Rates quoting for the cart's lines + shipping address, cheapest first (422 without an address). */
  shippingRates(cartId: string): Promise<ShippingRate[]> {
    return this.request('GET', `/carts/${seg(cartId)}/shipping_rates`);
  }

  /** Place the order (idempotent per cart). */
  checkout(cartId: string): Promise<Order> {
    return this.request('POST', `/carts/${seg(cartId)}/checkout`);
  }

  /** Guest order status: the cart id is the capability. */
  cartOrder(cartId: string): Promise<Order> {
    return this.request('GET', `/carts/${seg(cartId)}/order`);
  }

  /** Stripe PaymentIntent for an order (only when the backend mounts commercerack-payments).
   *  The backend only lets the order's signed-in customer or the guest holding its cart id pay it,
   *  so pass the cart id whenever it is known. */
  paymentIntent(orderId: string, cartId?: string): Promise<PaymentIntent> {
    return this.request('POST', '/payments/intents', cartId ? { order_id: orderId, cart_id: cartId } : { order_id: orderId });
  }

  /** PayPal order for an order; its id goes to PayPal's JS SDK. Same payer rules as `paymentIntent`. */
  paypalOrder(orderId: string, cartId?: string): Promise<PaypalOrder> {
    return this.request('POST', '/payments/paypal/orders', { order_id: orderId, cart_id: cartId });
  }

  /** Take the money for a PayPal order the shopper approved. */
  paypalCapture(paypalOrderId: string, orderId: string, cartId?: string): Promise<PaypalCapture> {
    const id = encodeURIComponent(paypalOrderId);
    return this.request('POST', `/payments/paypal/orders/${id}/capture`, { order_id: orderId, cart_id: cartId });
  }
}

export const api = new ApiClient({
  shopDomain: import.meta.env.VITE_SHOP_DOMAIN || 'localhost',
  token: getAccessToken,
});
export default api;

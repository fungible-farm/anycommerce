// Checkout flow: the step state machine runs in the Rust/wasm core (checkoutApply); this store only
// sequences REST calls between events and exposes UI state (errors, busy, rates, order).
import { defineStore } from 'pinia';
import { api, ApiError } from '@/api';
import {
  checkoutApply,
  checkoutInit,
  checkoutReachable,
  CoreError,
  type CheckoutEvent,
  type CheckoutState,
  type PaymentStatus,
  type Step,
} from '@/lib/core';
import type { Address, Cart, Order, ShippingRate } from '@/types';
import { useCartStore } from './cart';

export const stripeKey = (): string => import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY ?? '';
/** PayPal REST app client id (public); empty = no PayPal button. */
export const paypalClientId = (): string => import.meta.env.VITE_PAYPAL_CLIENT_ID ?? '';
/** Which PayPal the id belongs to. Anything but "live" is the sandbox, so a typo never takes real money. */
export const paypalEnvironment = (): 'production' | 'sandbox' =>
  import.meta.env.VITE_PAYPAL_ENV === 'live' ? 'production' : 'sandbox';
export const paysOnline = (): boolean => !!stripeKey() || !!paypalClientId();
/** The storefront API can't tell "shop has no rates (ships free)" from "no rate for this address", so a shop
 *  without rates opts in at build time; otherwise an empty quote means we don't ship there (checkout → 422). */
export const shipsFree = (): boolean => import.meta.env.VITE_SHOP_SHIPS_FREE === 'true';

/** Placed but not yet paid order: survives reloads so the shopper can get back to it (and pay). */
export const PENDING_ORDER_KEY = 'crk.pendingOrder';
export interface PendingOrder {
  /** The order's cart id: the capability for GET /carts/{id}/order and the /orders/{cartId} page. */
  cartId: string;
  number: number;
}
function readPendingOrder(): PendingOrder | null {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_ORDER_KEY) ?? 'null');
    return p && typeof p.cartId === 'string' ? p : null;
  } catch {
    return null;
  }
}

export const useCheckoutStore = defineStore('checkout', {
  state: () => ({
    pendingOrder: readPendingOrder(),
    state: checkoutInit() as CheckoutState,
    rates: [] as ShippingRate[],
    order: null as Order | null,
    /** Cart id of the placed order: the capability for GET /carts/{id}/order. */
    orderCartId: null as string | null,
    clientSecret: null as string | null,
    fieldErrors: {} as Record<string, string>,
    error: null as string | null,
    busy: false,
  }),

  getters: {
    step: (s): Step => s.state.step,
    reachable: (s): Step[] => checkoutReachable(s.state),
    shipsFree: (): boolean => shipsFree(),
  },

  actions: {
    /** Apply an event in the wasm core; on a domain error record it and return false. */
    apply(e: CheckoutEvent): boolean {
      this.error = null;
      this.fieldErrors = {};
      try {
        this.state = checkoutApply(this.state, e);
        return true;
      } catch (err) {
        if (!(err instanceof CoreError)) throw err;
        this.error = err.message;
        this.fieldErrors = err.fieldErrors;
        return false;
      }
    },

    /** Run REST calls; API errors land in `error`. */
    async remote(f: () => Promise<void>): Promise<boolean> {
      this.busy = true;
      try {
        await f();
        return true;
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e);
        return false;
      } finally {
        this.busy = false;
      }
    },

    begin() {
      if (this.state.step === 'done') this.$reset();
      this.apply({ type: 'begin', item_count: useCartStore().itemCount });
    },

    /** The cart was edited: an ongoing checkout (past cart, no order yet) goes back through contact/shipping
     *  so rates and totals are quoted again. Edits outside checkout or to a new cart after an order are not events.
     *  Discount/gift card changes keep the checkout unless the chosen rate stopped quoting (price-band rates). */
    cartChanged(change: 'lines' | 'promo' = 'lines', cart: Cart | null = null) {
      if (this.state.step === 'cart' || this.state.order_id) return;
      const rate = this.state.shipping_rate_id;
      if (change === 'promo' && (!rate || cart?.shipping_rate?.rate_id === rate)) return;
      this.apply({ type: 'cart_changed' });
      this.rates = [];
    },

    goTo(step: Step) {
      this.apply({ type: 'go_to', step });
    },

    async submitContact(email: string, shipping_address: Address) {
      const before = this.state;
      if (!this.apply({ type: 'submit_contact', email, shipping_address })) return;
      const cart = useCartStore();
      const ok = await this.remote(async () => {
        const id = (await cart.ensureCart()).id;
        cart.cart = await api.cartUpdate(id, {
          email: this.state.email!,
          shipping_address: this.state.shipping_address!,
        });
        this.rates = await api.shippingRates(id);
      });
      if (!ok) this.state = before;
    },

    async selectRate(rateId: string | null) {
      const before = this.state;
      const available = this.rates.map((r) => r.rate_id);
      if (!this.apply({ type: 'select_rate', rate_id: rateId, available, ships_free: shipsFree() })) return;
      if (!rateId) return;
      const cart = useCartStore();
      const ok = await this.remote(async () => {
        cart.cart = await api.cartUpdate((await cart.ensureCart()).id, { shipping_rate_id: rateId });
      });
      if (!ok) this.state = before;
    },

    async placeOrder() {
      const cart = useCartStore();
      const cartId = cart.cart?.id;
      if (!cartId) return;
      const placed = await this.remote(async () => {
        const order = await api.checkout(cartId);
        if (!this.apply({ type: 'order_placed', order_id: order.id })) throw new Error(this.error ?? 'checkout failed');
        this.order = order;
        this.orderCartId = cartId;
        this.pendingOrder = { cartId, number: order.number };
        localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(this.pendingOrder));
        cart.forget(); // the server completed this cart
      });
      if (placed) await this.startPayment();
    },

    /** Stripe PaymentIntent when a publishable key is configured; the PayPal button needs nothing up front.
     *  With neither, the order stays payment-pending. Retryable: a failed intent leaves the shopper on the payment step with the error. */
    async startPayment() {
      if (!this.order) return;
      const orderId = this.order.id;
      if (this.order.financial_status === 'paid') return this.completePayment('paid'); // gift cards covered it
      if (!paysOnline()) return this.completePayment('pending');
      if (!stripeKey()) return; // PayPal only
      let pending = false;
      await this.remote(async () => {
        try {
          this.clientSecret = (await api.paymentIntent(orderId, this.orderCartId ?? undefined)).client_secret;
        } catch (e) {
          // backend without Stripe → PayPal alone, or the order stays payment-pending
          if (!(e instanceof ApiError && e.isNotFound)) throw e;
          pending = !paypalClientId();
        }
      });
      if (pending) this.completePayment('pending');
    },

    completePayment(payment: PaymentStatus) {
      if (this.apply({ type: 'complete', payment }) && payment === 'paid' && this.orderCartId)
        this.markOrderSettled(this.orderCartId);
    },

    /** The order for this cart no longer needs the shopper (paid, or cancelled): drop the reminder. */
    markOrderSettled(cartId: string) {
      if (this.pendingOrder?.cartId !== cartId) return;
      this.pendingOrder = null;
      localStorage.removeItem(PENDING_ORDER_KEY);
    },
  },
});

import { defineStore } from 'pinia';
import { api, ApiError } from '@/api';
import { validateQuantity } from '@/lib/core';
import type { Cart } from '@/types';
import { useCheckoutStore } from './checkout';

export const CART_ID_KEY = 'crk.cartId';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export const useCartStore = defineStore('cart', {
  state: () => ({
    cart: null as Cart | null,
    loading: false,
    error: null as string | null,
  }),

  getters: {
    itemCount: (s): number => s.cart?.item_count ?? 0,
    isEmpty: (s): boolean => !s.cart || s.cart.lines.length === 0,
    quantityOf: (s) => (variantId: string): number =>
      s.cart?.lines.find((l) => l.variant_id === variantId)?.quantity ?? 0,
  },

  actions: {
    async load() {
      const id = localStorage.getItem(CART_ID_KEY);
      if (!id) return;
      try {
        this.cart = await api.cartDetail(id);
      } catch (e) {
        if (e instanceof ApiError && e.isNotFound) this.forget();
        else this.error = message(e);
      }
    },

    async ensureCart(): Promise<Cart> {
      if (this.cart) return this.cart;
      const c = await api.cartCreate();
      localStorage.setItem(CART_ID_KEY, c.id);
      this.cart = c;
      return c;
    },

    /** Run a cart mutation with loading/error bookkeeping; errors are rethrown for the caller. */
    async mutate(f: () => Promise<Cart>) {
      this.loading = true;
      this.error = null;
      try {
        this.cart = await f();
        useCheckoutStore().cartChanged(); // quoted rates/totals in an ongoing checkout are now stale
      } catch (e) {
        this.error = message(e);
        throw e;
      } finally {
        this.loading = false;
      }
    },

    /** `available`: variant stock (null = unlimited); quantity rules run in the wasm core first. */
    async addLine(variantId: string, quantity = 1, available: number | null = null) {
      await this.mutate(async () => {
        const q = validateQuantity(quantity, available, this.quantityOf(variantId), 'add');
        const c = await this.ensureCart();
        return api.cartItemAppend(c.id, variantId, q);
      });
    },

    /** Set a line's quantity (0 removes). */
    async setQuantity(variantId: string, quantity: number, available: number | null = null) {
      await this.mutate(async () => {
        const q = validateQuantity(quantity, available, 0, 'update');
        const c = await this.ensureCart();
        return api.cartLineSet(c.id, variantId, q);
      });
    },

    /** Drop the local cart (it was checked out, or the server forgot it). */
    forget() {
      localStorage.removeItem(CART_ID_KEY);
      this.cart = null;
    },
  },
});

import { defineStore } from 'pinia';
import { api, ApiError } from '@/api';
import type { Cart } from '@/types';

export const CART_ID_KEY = 'crk.cartId';

export const useCartStore = defineStore('cart', {
  state: () => ({
    cart: null as Cart | null,
    loading: false,
    error: null as string | null,
  }),

  getters: {
    itemCount: (s): number => s.cart?.item_count ?? 0,
    isEmpty: (s): boolean => !s.cart || s.cart.lines.length === 0,
  },

  actions: {
    async load() {
      const id = localStorage.getItem(CART_ID_KEY);
      if (!id) return;
      try {
        this.cart = await api.cartDetail(id);
      } catch (e) {
        if (e instanceof ApiError && e.isNotFound) {
          localStorage.removeItem(CART_ID_KEY);
          this.cart = null;
        } else {
          this.error = e instanceof Error ? e.message : String(e);
        }
      }
    },

    async ensureCart(): Promise<Cart> {
      if (this.cart) return this.cart;
      const c = await api.cartCreate();
      localStorage.setItem(CART_ID_KEY, c.id);
      this.cart = c;
      return c;
    },

    async addLine(variantId: string, quantity = 1) {
      this.loading = true;
      this.error = null;
      try {
        const c = await this.ensureCart();
        this.cart = await api.cartItemAppend(c.id, variantId, quantity);
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e);
        throw e;
      } finally {
        this.loading = false;
      }
    },
  },
});

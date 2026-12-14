import { defineStore } from 'pinia';
import { api, ApiError } from '@/api';
import type { Product } from '@/types';

export const useProductStore = defineStore('product', {
  state: () => ({
    products: new Map<string, Product>(),
    currentProduct: null as Product | null,
    notFound: false,
    loading: false,
    error: null as string | null,
  }),

  getters: {
    getProductByHandle: (state) => (handle: string) => state.products.get(handle),
  },

  actions: {
    async loadProduct(handle: string) {
      this.loading = true;
      this.error = null;
      this.notFound = false;
      this.currentProduct = null;
      try {
        const p = await api.productGet(handle);
        this.products.set(handle, p);
        this.currentProduct = p;
        return p;
      } catch (e) {
        if (e instanceof ApiError && e.isNotFound) this.notFound = true;
        else this.error = e instanceof Error ? e.message : String(e);
        return null;
      } finally {
        this.loading = false;
      }
    },
  },
});

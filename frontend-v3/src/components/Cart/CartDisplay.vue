<script setup lang="ts">
import { useCartStore } from '@/stores/cart';
import { formatMoney } from '@/lib/core';
import type { CartLine } from '@/types';
import CartTotals from './CartTotals.vue';
import PromoCodes from './PromoCodes.vue';

const cart = useCartStore();

async function setQty(l: CartLine, ev: Event) {
  const q = Number((ev.target as HTMLInputElement).value);
  await cart.setQuantity(l.variant_id, q, l.available).catch(() => undefined);
}
</script>

<template>
  <div class="cart-display">
    <div v-if="cart.cart && !cart.isEmpty">
      <table>
        <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th><th></th></tr></thead>
        <tbody>
          <tr v-for="l in cart.cart.lines" :key="l.variant_id" data-testid="cart-line">
            <td>
              <RouterLink :to="{ name: 'product', params: { handle: l.product_handle } }">{{ l.product_title }}</RouterLink>
              <small> — {{ l.variant_title }}</small>
            </td>
            <td>
              <input
                type="number" min="0" :value="l.quantity" :aria-label="`Quantity of ${l.product_title}`"
                data-testid="line-qty" :disabled="cart.loading" @change="setQty(l, $event)"
              />
            </td>
            <td>{{ formatMoney(l.unit_price) }}</td>
            <td data-testid="line-total">{{ formatMoney(l.line_total) }}</td>
            <td>
              <button type="button" :disabled="cart.loading" :aria-label="`Remove ${l.product_title}`"
                @click="cart.setQuantity(l.variant_id, 0).catch(() => undefined)">Remove</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="cart.error" class="error" role="alert">{{ cart.error }}</p>
      <PromoCodes />
      <CartTotals :cart="cart.cart" />
      <RouterLink :to="{ name: 'checkout' }" class="button" data-testid="checkout-link">Checkout</RouterLink>
    </div>
    <p v-else data-testid="cart-empty">Your cart is empty</p>
  </div>
</template>

<style scoped>
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.5rem; border-bottom: 1px solid #eee; }
input[type='number'] { width: 4.5rem; }
</style>

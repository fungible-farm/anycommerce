<script setup lang="ts">
import { useCartStore } from '@/stores/cart';
import { formatMoney } from '@/lib/money';

const cart = useCartStore();
</script>

<template>
  <div class="cart-display">
    <div v-if="cart.cart && !cart.isEmpty">
      <table>
        <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead>
        <tbody>
          <tr v-for="l in cart.cart.lines" :key="l.variant_id" data-testid="cart-line">
            <td>
              <RouterLink :to="{ name: 'product', params: { handle: l.product_handle } }">{{ l.product_title }}</RouterLink>
              <small> — {{ l.variant_title }}</small>
            </td>
            <td data-testid="line-qty">{{ l.quantity }}</td>
            <td>{{ formatMoney(l.unit_price) }}</td>
            <td data-testid="line-total">{{ formatMoney(l.line_total) }}</td>
          </tr>
        </tbody>
      </table>
      <p>Subtotal: <strong data-testid="cart-subtotal">{{ formatMoney(cart.cart.totals.subtotal) }}</strong></p>
      <p>Total: <strong data-testid="cart-total">{{ formatMoney(cart.cart.totals.total) }}</strong></p>
    </div>
    <p v-else data-testid="cart-empty">Your cart is empty</p>
  </div>
</template>

<style scoped>
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.5rem; border-bottom: 1px solid #eee; }
</style>

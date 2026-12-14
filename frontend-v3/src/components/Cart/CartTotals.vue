<script setup lang="ts">
import { formatMoney } from '@/lib/core';
import type { Cart } from '@/types';

defineProps<{ cart: Cart }>();
</script>

<template>
  <dl class="totals">
    <dt>Subtotal</dt><dd data-testid="cart-subtotal">{{ formatMoney(cart.totals.subtotal) }}</dd>
    <template v-if="cart.shipping_rate">
      <dt>Shipping ({{ cart.shipping_rate.name }})</dt><dd data-testid="cart-shipping">{{ formatMoney(cart.totals.shipping) }}</dd>
    </template>
    <template v-for="t in cart.tax_lines ?? []" :key="t.name">
      <dt>{{ t.name }}</dt><dd data-testid="cart-tax-line">{{ formatMoney(t.amount) }}</dd>
    </template>
    <template v-if="cart.totals.tax.amount_minor">
      <dt>Tax</dt><dd data-testid="cart-tax">{{ formatMoney(cart.totals.tax) }}</dd>
    </template>
    <dt>Total</dt><dd><strong data-testid="cart-total">{{ formatMoney(cart.totals.total) }}</strong></dd>
  </dl>
</template>

<style scoped>
.totals { display: grid; grid-template-columns: max-content max-content; gap: 0.25rem 2rem; }
dd { margin: 0; text-align: right; }
</style>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { api, ApiError } from '@/api';
import { formatMoney } from '@/lib/core';
import { useCheckoutStore } from '@/stores/checkout';
import type { Order } from '@/types';
import NotFoundView from './NotFoundView.vue';

// Guest order confirmation: the cart id is the capability (GET /carts/{id}/order).
const props = defineProps<{ cartId: string }>();
const checkout = useCheckoutStore();
const order = ref<Order | null>(null);
const notFound = ref(false);
const error = ref<string | null>(null);

watch(
  () => props.cartId,
  async (id) => {
    try {
      order.value = await api.cartOrder(id);
    } catch (e) {
      if (e instanceof ApiError && e.isNotFound) notFound.value = true;
      else error.value = e instanceof Error ? e.message : String(e);
    }
  },
  { immediate: true },
);

const paymentLabel = (o: Order) =>
  ({ pending: 'Payment pending', authorized: 'Payment authorized', paid: 'Paid' })[o.financial_status] ??
  o.financial_status.replace(/_/g, ' ');
</script>

<template>
  <NotFoundView v-if="notFound" what="Order" />
  <section v-else-if="order" data-testid="order-confirmation">
    <h1>Thank you! Order #<span data-testid="order-number">{{ order.number }}</span></h1>
    <p>A confirmation will be sent to <strong>{{ order.email }}</strong>.</p>
    <p data-testid="payment-status" :class="order.financial_status">
      {{ checkout.state.payment === 'paid' && order.financial_status === 'pending' ? 'Payment processing' : paymentLabel(order) }}
    </p>
    <table>
      <tbody>
        <tr v-for="l in order.lines" :key="l.id" data-testid="order-line">
          <td>{{ l.quantity }} × {{ l.title }} — {{ l.variant_title }}</td>
          <td>{{ formatMoney(l.total) }}</td>
        </tr>
      </tbody>
    </table>
    <dl class="totals">
      <dt>Subtotal</dt><dd>{{ formatMoney(order.subtotal) }}</dd>
      <dt>Shipping</dt><dd data-testid="order-shipping">{{ formatMoney(order.shipping) }}</dd>
      <dt>Tax</dt><dd data-testid="order-tax">{{ formatMoney(order.tax) }}</dd>
      <dt>Total</dt><dd><strong data-testid="order-total">{{ formatMoney(order.total) }}</strong></dd>
    </dl>
    <p v-if="order.shipping_address">Shipping to {{ order.shipping_address.first_name }} {{ order.shipping_address.last_name }},
      {{ order.shipping_address.line1 }}, {{ order.shipping_address.city }} {{ order.shipping_address.region }}
      {{ order.shipping_address.postal_code }}, {{ order.shipping_address.country }}</p>
    <RouterLink to="/">Continue shopping</RouterLink>
  </section>
  <p v-else-if="error" class="error">{{ error }}</p>
  <p v-else>Loading…</p>
</template>

<style scoped>
.totals { display: grid; grid-template-columns: max-content max-content; gap: 0.25rem 2rem; }
dd { margin: 0; text-align: right; }
</style>

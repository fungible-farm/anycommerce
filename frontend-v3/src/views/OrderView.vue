<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, ApiError } from '@/api';
import { formatMoney, orderAmountDue, subtractMoney } from '@/lib/core';
import { stripeKey, useCheckoutStore } from '@/stores/checkout';
import type { Order } from '@/types';
import StripePayment from '@/components/Checkout/StripePayment.vue';
import NotFoundView from './NotFoundView.vue';

// Guest order confirmation: the cart id is the capability (GET /carts/{id}/order).
const props = defineProps<{ cartId: string }>();
const checkout = useCheckoutStore();
const order = ref<Order | null>(null);
const notFound = ref(false);
const error = ref<string | null>(null);
const clientSecret = ref<string | null>(null);
const paying = ref(false);
const paidHere = ref(false);

async function load(id: string) {
  try {
    order.value = await api.cartOrder(id);
    // still awaiting payment (incl. gift-card part-paid) → keep the banner; otherwise it is settled
    if (!orderAmountDue(order.value)) checkout.markOrderSettled(id);
  } catch (e) {
    if (e instanceof ApiError && e.isNotFound) notFound.value = true;
    else error.value = e instanceof Error ? e.message : String(e);
  }
}
watch(() => props.cartId, load, { immediate: true });

/** What the order still owes (Rust core: open + pending/partially_paid with something left; authorized awaits capture). */
const due = computed(() => (order.value ? orderAmountDue(order.value) : null));
/** Resume payment: Stripe configured and something is still due. */
const canPay = computed(() => !!stripeKey() && !!due.value && !paidHere.value);
const returnUrl = computed(() => location.href);

async function pay() {
  if (!order.value) return;
  paying.value = true;
  error.value = null;
  try {
    clientSecret.value = (await api.paymentIntent(order.value.id, props.cartId)).client_secret;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    paying.value = false;
  }
}

async function onPaid() {
  paidHere.value = true;
  clientSecret.value = null;
  checkout.markOrderSettled(props.cartId);
  await load(props.cartId);
}

const paymentLabel = (o: Order) =>
  ({ pending: 'Payment pending', authorized: 'Payment authorized', partially_paid: 'Partially paid', paid: 'Paid' } as Record<string, string>)[o.financial_status] ??
  o.financial_status.replace(/_/g, ' ');
</script>

<template>
  <NotFoundView v-if="notFound" what="Order" />
  <section v-else-if="order" class="narrow" data-testid="order-confirmation">
    <h1>Thank you! Order #<span data-testid="order-number">{{ order.number }}</span></h1>
    <p>A confirmation will be sent to <strong>{{ order.email }}</strong>.</p>
    <p data-testid="payment-status" :class="order.financial_status">
      {{ (paidHere || checkout.state.payment === 'paid') && due ? 'Payment processing' : paymentLabel(order) }}
    </p>
    <div v-if="canPay" class="pay">
      <StripePayment v-if="clientSecret" :client-secret="clientSecret" :return-url="returnUrl"
        @paid="onPaid" @later="clientSecret = null" />
      <button v-else type="button" data-testid="pay-order" :disabled="paying" @click="pay">
        {{ order.paid.amount_minor && due ? `Pay ${formatMoney(due)} now` : 'Pay now' }}
      </button>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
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
      <template v-if="order.discount.amount_minor">
        <dt>Discount</dt><dd data-testid="order-discount">−{{ formatMoney(order.discount) }}</dd>
      </template>
      <dt>Shipping</dt><dd data-testid="order-shipping">{{ formatMoney(order.shipping) }}</dd>
      <dt>Tax</dt><dd data-testid="order-tax">{{ formatMoney(order.tax) }}</dd>
      <dt>Total</dt><dd><strong data-testid="order-total">{{ formatMoney(order.total) }}</strong></dd>
      <template v-if="order.paid.amount_minor">
        <dt>Paid</dt><dd data-testid="order-paid">−{{ formatMoney(order.paid) }}</dd>
        <dt>Due</dt><dd><strong data-testid="order-due">{{ formatMoney(subtractMoney(order.total, order.paid)) }}</strong></dd>
      </template>
    </dl>
    <p v-if="order.shipping_address">Shipping to {{ order.shipping_address.first_name }} {{ order.shipping_address.last_name }},
      {{ order.shipping_address.line1 }}, {{ order.shipping_address.city }} {{ order.shipping_address.region }}
      {{ order.shipping_address.postal_code }}, {{ order.shipping_address.country }}</p>
    <RouterLink to="/">Continue shopping</RouterLink>
  </section>
  <p v-else-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else>Loading…</p>
</template>

<style scoped>
table { width: 100%; border-collapse: collapse; }
td { padding: 0.5rem 0; border-bottom: var(--border); vertical-align: top; }
td:last-child { text-align: right; white-space: nowrap; padding-left: 1rem; }
</style>

<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { formatMoney } from '@/lib/core';
import type { Step } from '@/lib/core';
import { useCartStore } from '@/stores/cart';
import { paypalClientId, paysOnline, stripeKey, useCheckoutStore } from '@/stores/checkout';
import CartTotals from '@/components/Cart/CartTotals.vue';
import PromoCodes from '@/components/Cart/PromoCodes.vue';
import ContactForm from '@/components/Checkout/ContactForm.vue';
import ShippingStep from '@/components/Checkout/ShippingStep.vue';
import PaymentOptions from '@/components/Checkout/PaymentOptions.vue';

const cart = useCartStore();
const checkout = useCheckoutStore();
const router = useRouter();

const steps: { step: Step; label: string }[] = [
  { step: 'cart', label: 'Cart' },
  { step: 'contact', label: 'Contact' },
  { step: 'shipping', label: 'Shipping' },
  { step: 'payment', label: 'Review & pay' },
];
const returnUrl = computed(() =>
  checkout.orderCartId ? new URL(`/orders/${checkout.orderCartId}`, location.origin).href : location.href,
);

onMounted(async () => {
  if (!cart.cart) await cart.load();
  // reloaded after placing an order (the cart is gone; the order lives at /orders/{cartId}): go there to pay
  if (checkout.step === 'cart' && cart.isEmpty && checkout.pendingOrder)
    return router.replace({ name: 'order', params: { cartId: checkout.pendingOrder.cartId } });
  if (checkout.step === 'cart' || checkout.step === 'done') checkout.begin();
  if (checkout.step === 'cart') router.replace({ name: 'cart' }); // empty cart: nothing to check out
});

watch(
  () => checkout.step,
  (s) => {
    if (s === 'cart') router.push({ name: 'cart' });
    if (s === 'done' && checkout.orderCartId) router.push({ name: 'order', params: { cartId: checkout.orderCartId } });
  },
);
</script>

<template>
  <section class="narrow">
    <h1>Checkout</h1>
    <ol class="steps" data-testid="checkout-steps">
      <li v-for="s in steps" :key="s.step" :aria-current="checkout.step === s.step ? 'step' : undefined">
        <button v-if="checkout.reachable.includes(s.step) && s.step !== checkout.step" type="button" class="link"
          @click="checkout.goTo(s.step)">{{ s.label }}</button>
        <span v-else>{{ s.label }}</span>
      </li>
    </ol>
    <p v-if="checkout.error && !Object.keys(checkout.fieldErrors).length" class="error" role="alert">{{ checkout.error }}</p>

    <ContactForm v-if="checkout.step === 'contact'" />
    <ShippingStep v-else-if="checkout.step === 'shipping'" />
    <div v-else-if="checkout.step === 'payment'" data-testid="review">
      <template v-if="!checkout.order && cart.cart">
        <h2>Review</h2>
        <p>Ship to <strong>{{ checkout.state.shipping_address?.first_name }} {{ checkout.state.shipping_address?.last_name }}</strong>,
          {{ checkout.state.shipping_address?.line1 }}, {{ checkout.state.shipping_address?.city }}
          {{ checkout.state.shipping_address?.region }} {{ checkout.state.shipping_address?.postal_code }},
          {{ checkout.state.shipping_address?.country }} · {{ checkout.state.email }}</p>
        <ul>
          <li v-for="l in cart.cart.lines" :key="l.variant_id">{{ l.quantity }} × {{ l.product_title }} — {{ l.variant_title }}
            ({{ formatMoney(l.line_total) }})</li>
        </ul>
        <PromoCodes />
        <CartTotals :cart="cart.cart" />
        <p v-if="!paysOnline()" class="note" data-testid="payment-note">Payment is collected after the order is placed.</p>
        <button type="button" :disabled="checkout.busy" @click="checkout.placeOrder()">Place order</button>
      </template>
      <template v-else-if="checkout.order">
        <h2>Payment for order #{{ checkout.order.number }}</h2>
        <p>Total {{ formatMoney(checkout.order.total) }}<template v-if="checkout.order.paid?.amount_minor">
          · paid by gift card {{ formatMoney(checkout.order.paid) }}</template></p>
        <PaymentOptions v-if="checkout.clientSecret || (paypalClientId() && !checkout.busy)" :order-id="checkout.order.id"
          :cart-id="checkout.orderCartId ?? undefined" :currency="checkout.order.total.currency"
          :client-secret="checkout.clientSecret" :return-url="returnUrl"
          @paid="checkout.completePayment('paid')" @later="checkout.completePayment('pending')" />
        <button v-if="stripeKey() && !checkout.clientSecret" type="button" :disabled="checkout.busy" @click="checkout.startPayment()">{{ paypalClientId() ? 'Pay by card' : 'Retry payment' }}</button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.steps { display: flex; flex-wrap: wrap; gap: 0.25rem 1.5rem; align-items: baseline; list-style: none; margin: 0 0 1rem; padding: 0; color: var(--muted); }
.steps button { margin: 0; }
.steps [aria-current='step'] { font-weight: 700; color: var(--ink); }
</style>

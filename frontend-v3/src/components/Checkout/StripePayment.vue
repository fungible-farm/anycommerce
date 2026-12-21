<script setup lang="ts">
// Stripe Payment Element (cards, wallets). Loaded only when VITE_STRIPE_PUBLISHABLE_KEY is set and the
// backend returned a PaymentIntent client secret. The webhook marks the order paid server-side.
import { onMounted, ref } from 'vue';
import type { Stripe, StripeElements } from '@stripe/stripe-js';
import { stripeKey } from '@/stores/checkout';

const props = defineProps<{ clientSecret: string; returnUrl: string }>();
/** paid: Stripe confirmed (the webhook marks the order paid server-side); later: shopper defers payment. */
const emit = defineEmits<{ paid: []; later: [] }>();
const el = ref<HTMLElement | null>(null);
const ready = ref(false);
const paying = ref(false);
const error = ref<string | null>(null);
let stripe: Stripe | null = null;
let elements: StripeElements | null = null;

onMounted(async () => {
  try {
    const { loadStripe } = await import('@stripe/stripe-js');
    stripe = await loadStripe(stripeKey());
    if (!stripe || !el.value) throw new Error('Stripe.js failed to load');
    elements = stripe.elements({ clientSecret: props.clientSecret });
    const pe = elements.create('payment');
    pe.on('ready', () => (ready.value = true));
    pe.mount(el.value);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
});

async function pay() {
  if (!stripe || !elements) return;
  paying.value = true;
  error.value = null;
  const { error: err } = await stripe.confirmPayment({
    elements,
    redirect: 'if_required',
    confirmParams: { return_url: props.returnUrl },
  });
  paying.value = false;
  if (err) error.value = err.message ?? 'Payment failed';
  else emit('paid');
}
</script>

<template>
  <div class="stripe-payment">
    <div ref="el" data-testid="payment-element" />
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <button type="button" :disabled="!ready || paying" @click="pay">Pay now</button>
    <button type="button" class="link" @click="emit('later')">Pay later</button>
  </div>
</template>

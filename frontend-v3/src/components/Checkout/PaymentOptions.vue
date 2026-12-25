<script setup lang="ts">
// Every way this shop takes money online for one placed order: card (Stripe), PayPal, or both.
import { paypalClientId } from '@/stores/checkout';
import PayPalPayment from './PayPalPayment.vue';
import StripePayment from './StripePayment.vue';

defineProps<{ orderId: string; cartId?: string; currency: string; clientSecret: string | null; returnUrl: string }>();
const emit = defineEmits<{ paid: []; later: [] }>();
</script>

<template>
  <div class="payment-options">
    <template v-if="paypalClientId()">
      <PayPalPayment :order-id="orderId" :cart-id="cartId" :currency="currency" @paid="emit('paid')" />
      <p v-if="clientSecret" class="or" aria-hidden="true">or pay by card</p>
    </template>
    <StripePayment v-if="clientSecret" :client-secret="clientSecret" :return-url="returnUrl"
      @paid="emit('paid')" @later="emit('later')" />
    <button v-else type="button" class="link" @click="emit('later')">Pay later</button>
  </div>
</template>

<style scoped>
.or { margin: 1rem 0; color: var(--muted); text-align: center; }
</style>

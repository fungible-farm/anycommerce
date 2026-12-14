<script setup lang="ts">
import { ref } from 'vue';
import { formatMoney } from '@/lib/core';
import { useCheckoutStore } from '@/stores/checkout';

const checkout = useCheckoutStore();
const chosen = ref<string | null>(checkout.state.shipping_rate_id ?? checkout.rates[0]?.rate_id ?? null);
</script>

<template>
  <form @submit.prevent="checkout.selectRate(chosen)">
    <h2>Shipping method</h2>
    <fieldset v-if="checkout.rates.length" data-testid="shipping-rates">
      <legend class="sr-only">Shipping method</legend>
      <label v-for="r in checkout.rates" :key="r.rate_id" class="rate">
        <input v-model="chosen" type="radio" name="shipping_rate" :value="r.rate_id" />
        {{ r.name }} — <strong>{{ r.price.amount_minor === 0 ? 'Free' : formatMoney(r.price) }}</strong>
      </label>
    </fieldset>
    <p v-else data-testid="free-shipping">Free shipping</p>
    <p v-if="checkout.fieldErrors.shipping_rate_id" class="error">{{ checkout.fieldErrors.shipping_rate_id }}</p>
    <button type="submit" :disabled="checkout.busy">Continue to review</button>
  </form>
</template>

<style scoped>
.rate { display: block; margin: 0.5rem 0; }
fieldset { border: 0; padding: 0; }
</style>

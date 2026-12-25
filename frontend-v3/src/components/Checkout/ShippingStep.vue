<script setup lang="ts">
import { ref, watch } from 'vue';
import { formatMoney } from '@/lib/core';
import { useCheckoutStore } from '@/stores/checkout';

const checkout = useCheckoutStore();
const chosen = ref<string | null>(null);
// default to the saved choice, else the cheapest quote (rates may arrive after this step mounts)
watch(
  () => checkout.rates,
  (rates) => {
    if (!rates.some((r) => r.rate_id === chosen.value))
      chosen.value = rates.find((r) => r.rate_id === checkout.state.shipping_rate_id)?.rate_id ?? rates[0]?.rate_id ?? null;
  },
  { immediate: true },
);
</script>

<template>
  <form @submit.prevent="checkout.selectRate(chosen)">
    <h2>Shipping method</h2>
    <p v-if="checkout.busy && !checkout.rates.length" data-testid="rates-loading">Loading shipping rates…</p>
    <fieldset v-else-if="checkout.rates.length" data-testid="shipping-rates">
      <legend class="sr-only">Shipping method</legend>
      <label v-for="r in checkout.rates" :key="r.rate_id" class="rate">
        <input v-model="chosen" type="radio" name="shipping_rate" :value="r.rate_id" />
        {{ r.name }} — <strong>{{ r.price.amount_minor === 0 ? 'Free' : formatMoney(r.price) }}</strong>
      </label>
    </fieldset>
    <p v-else-if="checkout.shipsFree" data-testid="free-shipping">Free shipping</p>
    <template v-else>
      <p class="error" role="alert" data-testid="no-shipping">We don't ship to this address.</p>
      <button type="button" class="link" @click="checkout.goTo('contact')">Change address</button>
    </template>
    <p v-if="checkout.fieldErrors.shipping_rate_id" class="error">{{ checkout.fieldErrors.shipping_rate_id }}</p>
    <button type="submit" :disabled="checkout.busy || (!checkout.rates.length && !checkout.shipsFree)">Continue to review</button>
  </form>
</template>

<style scoped>
.rate { display: flex; gap: 0.5rem; align-items: center; min-height: 2.75rem; }
fieldset { border: 0; margin: 0; padding: 0; }
</style>

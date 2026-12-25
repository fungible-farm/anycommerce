<script setup lang="ts">
// What would this customer pay? Runs the checkout's own rules (Rust, wasm) on the saved zones, rates and taxes.
import { computed, ref } from 'vue';
import type { Schemas } from '@/api/client';
import { countries, estimateDelivery, formatMoney, parseMoney, problemOf, type Estimate } from '@/lib/core';
import { percent } from '@/lib/percent';

const props = defineProps<{ zones: Schemas['Zone'][]; rates: Schemas['Rate'][]; taxes: Schemas['TaxRate'][]; currency: string }>();
const items = countries().map((c) => ({ label: c.name, value: c.code }));
const form = ref({ country: props.zones[0]?.countries[0] ?? 'US', province: '', value: '50', weight: '500' });
const money = (amount_minor: number) => formatMoney({ amount_minor, currency: props.currency });
const result = computed((): { ways: Estimate[]; problem?: string } => {
  const f = form.value;
  if (!/^\d{1,9}$/.test(f.weight.trim())) return { ways: [], problem: 'Weight: enter whole grams' };
  try {
    const basket = { subtotal_minor: parseMoney(f.value, props.currency).amount_minor, weight_g: Number(f.weight), country: f.country, province: f.province };
    return { ways: estimateDelivery(basket, props.zones, props.rates, props.taxes) };
  } catch (e) {
    return { ways: [], problem: problemOf(e) };
  }
});
</script>

<template>
  <UCard as="section" aria-label="Price check">
    <template #header><h2 class="font-semibold text-highlighted">What would a customer pay?</h2></template>
    <div class="flex flex-wrap items-end gap-4">
      <UFormField label="Country"><USelectMenu v-model="form.country" :items="items" value-key="value" class="w-56" /></UFormField>
      <UFormField label="Region code"><UInput v-model="form.province" placeholder="NSW" class="w-28" /></UFormField>
      <UFormField :label="`Goods (${currency})`"><UInput v-model="form.value" inputmode="decimal" class="w-28" /></UFormField>
      <UFormField label="Weight (g)"><UInput v-model="form.weight" inputmode="numeric" class="w-28" /></UFormField>
    </div>
    <p v-if="result.problem" role="alert" class="mt-4 text-highlighted">{{ result.problem }}</p>
    <ul class="mt-4 divide-y divide-default" aria-label="Ways to deliver" aria-live="polite">
      <li v-for="w in result.ways" :key="w.shipping?.rate_id ?? 'none'" class="flex flex-wrap gap-x-6 gap-y-1 py-2">
        <span class="grow text-highlighted">{{ w.shipping ? `${w.shipping.name}: ${money(w.shipping.price_minor)}` : 'Nothing ships there' }}</span>
        <span v-for="t in w.taxes" :key="t.name">{{ t.name }} {{ percent(t.rate_bps) }} %: {{ money(t.amount_minor) }}</span>
        <b class="text-highlighted">{{ money(w.total_minor) }}</b>
      </li>
    </ul>
  </UCard>
</template>

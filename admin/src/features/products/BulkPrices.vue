<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Schemas } from '@/api/client';
import { formatMoney, problemOf } from '@/lib/core';
import { count } from '@/lib/format';
import { parseChange, preview, toEdits, type Kind } from './prices';

const props = defineProps<{ products: Schemas['Product'][]; currency: string; busy: boolean }>();
const emit = defineEmits<{ apply: [Schemas['PriceEdit'][]]; close: [] }>();
const KINDS: { label: string; value: Kind }[] = [
  { label: 'By a percentage', value: 'percent' }, { label: 'By an amount', value: 'amount' }, { label: 'To one price', value: 'set' },
];
const HINT: Record<Kind, string> = { percent: 'Such as -15 for 15 % off', amount: 'Such as 2.50, or -2.50 to take off', set: 'The new price of every variant' };
const kind = ref<Kind>('percent');
const text = ref('');
const result = computed<ReturnType<typeof preview>>(() => {
  if (!text.value.trim()) return { lines: [] };
  try {
    return preview(props.products, parseChange(kind.value, text.value, props.currency));
  } catch (e) {
    return { lines: [], problem: problemOf(e) };
  }
});
</script>

<template>
  <UCard as="section" aria-label="Change prices">
    <form class="flex flex-col gap-4" @submit.prevent="emit('apply', toEdits(result.lines))">
      <div class="grid gap-3 sm:grid-cols-2">
        <UFormField :label="`Change the prices of ${count(products.length, 'product')}`"><USelect v-model="kind" :items="KINDS" class="w-full" /></UFormField>
        <UFormField :label="kind === 'percent' ? 'Percent' : `Amount (${currency})`" :help="HINT[kind]" :error="result.problem" :ui="{ help: 'text-default', error: 'text-highlighted' }">
          <UInput v-model="text" autocomplete="off" class="w-full" />
        </UFormField>
      </div>
      <table v-if="result.lines.length" class="w-full" aria-label="Price preview">
        <thead class="text-left text-highlighted"><tr><th class="py-1">Product</th><th>Variant</th><th class="text-right">Now</th><th class="text-right">New</th></tr></thead>
        <tbody class="divide-y divide-default">
          <tr v-for="l in result.lines" :key="l.variant_id">
            <td class="py-1">{{ l.product }}</td><td>{{ l.variant }}</td>
            <td class="text-right">{{ formatMoney(l.from) }}</td><td class="text-right font-medium text-highlighted">{{ formatMoney(l.to) }}</td>
          </tr>
        </tbody>
      </table>
      <p v-else-if="text.trim() && !result.problem">Nothing would change.</p>
      <div class="flex gap-2">
        <UButton type="submit" :disabled="busy || !result.lines.length">Change {{ count(result.lines.length, 'price') }}</UButton>
        <UButton color="neutral" variant="ghost" @click="emit('close')">Close</UButton>
      </div>
    </form>
  </UCard>
</template>

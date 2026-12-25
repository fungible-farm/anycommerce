<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney } from '@/lib/core';
import { useTask } from '@/lib/task';
import { stateOf, worth } from './discount';

const { error, run } = useTask();
const codes = ref<Schemas['DiscountCode'][]>();
const currency = session.me?.shop.currency ?? 'USD';
void run(async () => void (codes.value = await body(api.GET('/admin/api/v1/discount_codes'))));
</script>

<template>
  <PagePanel id="discounts" title="Discounts" :error="error">
    <template #actions><UButton v-if="allows('admin')" :to="{ name: 'new-discount' }" icon="i-lucide-plus">New discount</UButton></template>
    <p v-if="codes && !codes.length">No discount codes yet. Customers type a code at checkout.</p>
    <ul v-if="codes?.length" class="divide-y divide-default" aria-label="Discount codes">
      <li v-for="d in codes" :key="d.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
        <RouterLink :to="{ name: 'discount', params: { id: d.id } }" class="min-w-32 font-semibold text-highlighted underline">{{ d.code }}</RouterLink>
        <span class="grow">
          {{ worth(d, currency) }}<template v-if="d.product_ids.length">, some products</template><template v-if="d.min_subtotal_minor">, orders from {{ formatMoney({ amount_minor: d.min_subtotal_minor, currency }) }}</template>
        </span>
        <span>{{ d.usage_count }}{{ d.usage_limit == null ? '' : ` of ${d.usage_limit}` }} used</span>
        <StatusBadge :status="stateOf(d)" />
      </li>
    </ul>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { count } from '@/lib/format';
import { useTask } from '@/lib/task';
import { PRESETS } from '@/features/orders/filters';
import SalesChart from './SalesChart.vue';
import SalesTiles from './SalesTiles.vue';

const { error, run } = useTask();
const report = ref<Schemas['SalesReport']>();
void run(async () => void (report.value = await body(api.GET('/admin/api/v1/reports/sales'))));

// the list behind each number is a view of the order page
const orders = (view: string) => ({ name: 'orders', query: PRESETS.find((p) => p.name === view)?.filters });
const waiting = computed(() => {
  const w = report.value?.waiting;
  if (!w) return [];
  return [
    { n: w.to_ship, text: `${count(w.to_ship, 'paid order')} to ship`, icon: 'i-lucide-truck', to: orders('To ship') },
    { n: w.partly_shipped, text: `${count(w.partly_shipped, 'order')} partly shipped`, icon: 'i-lucide-package-open', to: orders('Partly shipped') },
    { n: w.unpaid, text: `${count(w.unpaid, 'order')} not paid yet`, icon: 'i-lucide-hourglass', to: orders('Unpaid') },
    { n: w.to_capture, text: `${count(w.to_capture, 'card payment')} to capture`, icon: 'i-lucide-credit-card', to: orders('To capture') },
    { n: w.out_of_stock, text: `${count(w.out_of_stock, 'variant')} out of stock`, icon: 'i-lucide-package-x', to: { name: 'stock', query: { max: '0' } } },
  ].filter((i) => i.n > 0);
});
</script>

<template>
  <PagePanel id="home" :title="session.me?.shop.name ?? 'Home'" :error="error">
    <template v-if="report">
      <UCard as="section" aria-label="Waiting for you">
        <template #header><h2 class="font-semibold text-highlighted">Waiting for you</h2></template>
        <ul v-if="waiting.length" class="flex flex-wrap gap-x-8 gap-y-3">
          <li v-for="w in waiting" :key="w.icon" class="flex items-center gap-2">
            <UIcon :name="w.icon" class="size-5" />
            <RouterLink :to="w.to" class="font-medium text-highlighted underline">{{ w.text }}</RouterLink>
          </li>
        </ul>
        <p v-else>Nothing. All paid orders have shipped.</p>
      </UCard>
      <UCard as="section" aria-label="Last 30 days">
        <template #header>
          <div class="flex flex-wrap items-baseline justify-between gap-2">
            <h2 class="font-semibold text-highlighted">Last 30 days</h2>
            <RouterLink :to="{ name: 'sales-report' }" class="underline">Sales report</RouterLink>
          </div>
        </template>
        <div class="flex flex-col gap-6">
          <SalesTiles :report="report" />
          <SalesChart :rows="report.rows" :currency="report.currency" by="day" />
        </div>
      </UCard>
    </template>
  </PagePanel>
</template>

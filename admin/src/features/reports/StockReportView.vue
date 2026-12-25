<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { formatMoney, moneyToDecimal, writeSheet } from '@/lib/core';
import { download } from '@/lib/download';
import { count } from '@/lib/format';
import { useTask } from '@/lib/task';
import ReportNav from './ReportNav.vue';

type Row = Schemas['StockReportRow'];
const { busy, error, run } = useTask();
const report = ref<Schemas['StockReport']>();
const days = ref(30);
const items = [7, 30, 90, 365].map((value) => ({ label: `the past ${value} days`, value }));
watch(days, (d) => run(async () => void (report.value = await body(api.GET('/admin/api/v1/reports/stock', { params: { query: { days: d } } })))), { immediate: true });

const money = (amount_minor: number) => ({ amount_minor, currency: report.value!.currency });
const right = { class: { th: 'text-right', td: 'text-right tabular-nums' } };
const left = (r: Row) => (r.days_left === null || r.days_left === undefined ? 'No sales' : r.available <= 0 ? 'Out of stock' : count(r.days_left, 'day'));
const columns = computed<TableColumn<Row>[]>(() => [
  { id: 'product', header: 'Product' },
  { id: 'sku', header: 'SKU', cell: ({ row }) => row.original.sku ?? '' },
  { id: 'available', header: 'Available', meta: right, cell: ({ row }) => row.original.available.toLocaleString() },
  { id: 'sold', header: 'Sold', meta: right, cell: ({ row }) => row.original.sold.toLocaleString() },
  { id: 'left', header: 'Lasts', meta: right, cell: ({ row }) => left(row.original) },
  { id: 'value', header: 'Value', meta: right, cell: ({ row }) => formatMoney(money(row.original.value_minor)) },
]);
const save = () => {
  const rows = report.value!.rows.map((r) => [r.product_title, r.variant_title, r.sku ?? '', String(r.available), String(r.sold), String(r.days_left ?? ''), moneyToDecimal(money(r.value_minor))]);
  download('stock-report.csv', writeSheet([['Product', 'Variant', 'SKU', 'Available', 'Sold', 'Days left', 'Value'], ...rows]));
};
</script>

<template>
  <PagePanel id="stock-report" title="Reports" :error="error">
    <template #actions><UButton icon="i-lucide-download" color="neutral" variant="outline" :disabled="!report" @click="save">Download CSV</UButton></template>
    <ReportNav />
    <UFormField label="Sales of"><USelect v-model="days" :items="items" class="w-48" /></UFormField>
    <div v-if="report" class="flex flex-col gap-4" :class="{ 'opacity-60': busy }" :aria-busy="busy">
      <p>{{ count(report.units, 'item') }} in stock, worth {{ formatMoney(money(report.value_minor)) }} at today's prices. What runs out first is on top.</p>
      <UEmpty v-if="!report.rows.length" icon="i-lucide-warehouse" title="No product tracks its stock" />
      <UTable v-else tabindex="0" role="region" aria-label="Stock" :data="report.rows" :columns="columns" :get-row-id="(r: Row) => r.variant_id" :ui="{ td: 'text-default' }">
        <template #product-cell="{ row: { original: r } }">
          <RouterLink :to="{ name: 'stock-item', params: { product: r.product_id } }" class="font-medium text-highlighted underline">{{ r.product_title }}</RouterLink>
          <div class="text-sm">{{ r.variant_title }}</div>
        </template>
      </UTable>
    </div>
  </PagePanel>
</template>

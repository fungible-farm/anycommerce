<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { formatMoney, moneyToDecimal, writeSheet } from '@/lib/core';
import { download } from '@/lib/download';
import { count } from '@/lib/format';
import RangeBar from './RangeBar.vue';
import ReportNav from './ReportNav.vue';
import { useReport } from './useReport';

type Row = Schemas['ProductSales'];
const { busy, error, report } = useReport(({ from, to, days }) => body(api.GET('/admin/api/v1/reports/products', { params: { query: { from, to, days } } })));
const money = (amount_minor: number) => ({ amount_minor, currency: report.value!.currency });
const right = { class: { th: 'text-right', td: 'text-right tabular-nums' } };
const columns: TableColumn<Row>[] = [
  { id: 'product', header: 'Product' },
  { id: 'sku', header: 'SKU', cell: ({ row }) => row.original.sku ?? '' },
  { id: 'orders', header: 'Orders', meta: right, cell: ({ row }) => row.original.orders.toLocaleString() },
  { id: 'quantity', header: 'Sold', meta: right, cell: ({ row }) => row.original.quantity.toLocaleString() },
  { id: 'returned', header: 'Returned', meta: right, cell: ({ row }) => row.original.returned.toLocaleString() },
  { id: 'sales', header: 'Sales', meta: right, cell: ({ row }) => formatMoney(money(row.original.sales_minor)) },
];
const save = () => {
  const r = report.value!;
  const rows = r.rows.map((x) => [x.title, x.variant_title, x.sku ?? '', String(x.orders), String(x.quantity), String(x.returned), moneyToDecimal(money(x.sales_minor))]);
  download(`products-${r.from}-${r.to}.csv`, writeSheet([['Product', 'Variant', 'SKU', 'Orders', 'Sold', 'Returned', 'Sales'], ...rows]));
};
</script>

<template>
  <PagePanel id="product-report" title="Reports" :error="error">
    <template #actions><UButton icon="i-lucide-download" color="neutral" variant="outline" :disabled="!report" @click="save">Download CSV</UButton></template>
    <ReportNav />
    <RangeBar :from="report?.from" :to="report?.to" />
    <div v-if="report" class="flex flex-col gap-4" :class="{ 'opacity-60': busy }" :aria-busy="busy">
      <p>{{ count(report.quantity, 'item') }} sold for {{ formatMoney(money(report.sales_minor)) }}, before order discounts, shipping and tax.</p>
      <UEmpty v-if="!report.rows.length" icon="i-lucide-tag" title="Nothing sold in this range" />
      <UTable v-else tabindex="0" role="region" aria-label="Products sold" :data="report.rows" :columns="columns" :ui="{ td: 'text-default' }">
        <template #product-cell="{ row: { original: r } }">
          <RouterLink v-if="r.product_id" :to="{ name: 'product', params: { id: r.product_id } }" class="font-medium text-highlighted underline">{{ r.title }}</RouterLink>
          <span v-else class="font-medium text-highlighted">{{ r.title }}</span>
          <div class="text-sm">{{ r.variant_title }}</div>
        </template>
      </UTable>
    </div>
  </PagePanel>
</template>

<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { formatMoney, moneyToDecimal, writeSheet } from '@/lib/core';
import { download } from '@/lib/download';
import RangeBar from './RangeBar.vue';
import ReportNav from './ReportNav.vue';
import { useReport } from './useReport';

type Row = Schemas['DiscountSales'];
const { busy, error, report } = useReport(({ from, to, days }) => body(api.GET('/admin/api/v1/reports/discounts', { params: { query: { from, to, days } } })));
const money = (amount_minor: number) => ({ amount_minor, currency: report.value!.currency });
const right = { class: { th: 'text-right', td: 'text-right tabular-nums' } };
const columns: TableColumn<Row>[] = [
  { id: 'code', header: 'Code', cell: ({ row }) => row.original.code },
  { id: 'orders', header: 'Orders', meta: right, cell: ({ row }) => row.original.orders.toLocaleString() },
  { id: 'discount', header: 'Discount', meta: right, cell: ({ row }) => formatMoney(money(row.original.discount_minor)) },
  { id: 'total', header: 'Order totals', meta: right, cell: ({ row }) => formatMoney(money(row.original.total_minor)) },
];
const save = () => {
  const r = report.value!;
  const rows = r.rows.map((x) => [x.code, String(x.orders), moneyToDecimal(money(x.discount_minor)), moneyToDecimal(money(x.total_minor))]);
  download(`discounts-${r.from}-${r.to}.csv`, writeSheet([['Code', 'Orders', 'Discount', 'Order totals'], ...rows]));
};
</script>

<template>
  <PagePanel id="discount-report" title="Reports" :error="error">
    <template #actions><UButton icon="i-lucide-download" color="neutral" variant="outline" :disabled="!report" @click="save">Download CSV</UButton></template>
    <ReportNav />
    <RangeBar :from="report?.from" :to="report?.to" />
    <div v-if="report" class="flex flex-col gap-4" :class="{ 'opacity-60': busy }" :aria-busy="busy">
      <p>{{ formatMoney(money(report.discount_minor)) }} in discounts on all orders. Deleted codes are not listed.</p>
      <UEmpty v-if="!report.rows.length" icon="i-lucide-badge-percent" title="No discount code was used in this range" />
      <UTable v-else tabindex="0" role="region" aria-label="Discounts" :data="report.rows" :columns="columns" :get-row-id="(r: Row) => r.code" :ui="{ td: 'text-default' }" />
    </div>
  </PagePanel>
</template>

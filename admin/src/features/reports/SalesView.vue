<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui';
import { computed } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { formatMoney, moneyToDecimal, writeSheet } from '@/lib/core';
import { download } from '@/lib/download';
import { day } from '@/lib/format';
import RangeBar from './RangeBar.vue';
import ReportNav from './ReportNav.vue';
import SalesChart from './SalesChart.vue';
import SalesTiles from './SalesTiles.vue';
import { useReport } from './useReport';

type Row = Schemas['SalesRow'];
const { busy, error, report, range } = useReport((query) => body(api.GET('/admin/api/v1/reports/sales', { params: { query } })));
const by = computed(() => range.value.by ?? 'day');

const NUMBERS = [
  ['orders', 'Orders'],
  ['items', 'Items'],
] as const;
const AMOUNTS = [
  ['subtotal_minor', 'Subtotal'],
  ['discount_minor', 'Discounts'],
  ['shipping_minor', 'Shipping'],
  ['tax_minor', 'Tax'],
  ['total_minor', 'Total'],
  ['refunded_minor', 'Refunded'],
  ['net_minor', 'Net'],
] as const;
const money = (amount_minor: number) => ({ amount_minor, currency: report.value!.currency });
const right = { class: { th: 'text-right', td: 'text-right tabular-nums' } };
const columns = computed<TableColumn<Row>[]>(() => [
  { id: 'start', header: { day: 'Day', week: 'Week of', month: 'Month' }[by.value], cell: ({ row }) => day(row.original.start, by.value === 'month' ? { month: 'long', year: 'numeric' } : undefined), footer: 'Total' },
  ...NUMBERS.map(([k, header]): TableColumn<Row> => ({ id: k, header, meta: right, cell: ({ row }) => row.original[k].toLocaleString(), footer: () => report.value!.total[k].toLocaleString() })),
  ...AMOUNTS.map(([k, header]): TableColumn<Row> => ({ id: k, header, meta: right, cell: ({ row }) => formatMoney(money(row.original[k])), footer: () => formatMoney(money(report.value!.total[k])) })),
]);
const save = () => {
  const r = report.value!;
  const line = (s: Schemas['Sales']) => [...NUMBERS.map(([k]) => String(s[k])), ...AMOUNTS.map(([k]) => moneyToDecimal(money(s[k])))];
  download(`sales-${r.from}-${r.to}.csv`, writeSheet([['From', ...NUMBERS.map((n) => n[1]), ...AMOUNTS.map((a) => a[1])], ...r.rows.map((x) => [x.start, ...line(x)])]));
};
</script>

<template>
  <PagePanel id="sales-report" title="Reports" :error="error">
    <template #actions><UButton icon="i-lucide-download" color="neutral" variant="outline" :disabled="!report" @click="save">Download CSV</UButton></template>
    <ReportNav />
    <RangeBar :from="report?.from" :to="report?.to" periods />
    <div v-if="report" class="flex flex-col gap-6" :class="{ 'opacity-60': busy }" :aria-busy="busy">
      <SalesTiles :report="report" />
      <SalesChart :rows="report.rows" :currency="report.currency" :by="by" />
      <p class="text-sm">Orders count on the day they were placed ({{ report.timezone }}), with all refunds on them since. Cancelled orders do not count.</p>
      <UTable tabindex="0" role="region" aria-label="Sales" :data="report.rows" :columns="columns" :get-row-id="(r: Row) => r.start" :ui="{ td: 'text-default', tfoot: 'font-semibold text-highlighted' }" />
    </div>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Schemas } from '@/api/client';
import { formatMoney } from '@/lib/core';
import { change } from './report';
import StatTile from './StatTile.vue';

const props = defineProps<{ report: Schemas['SalesReport'] }>();
const money = (amount_minor: number) => formatMoney({ amount_minor, currency: props.report.currency });
const tiles = computed(() => {
  const { total: now, previous: before } = props.report;
  const mean = (s: Schemas['Sales']) => (s.orders ? Math.round(s.total_minor / s.orders) : 0);
  return [
    { label: 'Net sales', value: money(now.net_minor), change: change(now.net_minor, before.net_minor) },
    { label: 'Orders', value: now.orders.toLocaleString(), change: change(now.orders, before.orders) },
    { label: 'Average order', value: money(mean(now)), change: change(mean(now), mean(before)) },
    { label: 'Refunded', value: money(now.refunded_minor), change: change(now.refunded_minor, before.refunded_minor) },
  ];
});
</script>

<template>
  <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
    <StatTile v-for="t in tiles" :key="t.label" v-bind="t" :note="t.change ? 'on the period before' : undefined" />
  </div>
</template>

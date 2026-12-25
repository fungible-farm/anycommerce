<script setup lang="ts">
// Tabs of the reports; the range moves along between them.
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { queryOf, rangeOf } from './report';

const pages = [
  { name: 'sales-report', label: 'Sales' },
  { name: 'product-report', label: 'Products' },
  { name: 'stock-report', label: 'Stock' },
  { name: 'discount-report', label: 'Discounts' },
] as const;
const route = useRoute();
const items = computed(() =>
  pages.map((p) => ({ label: p.label, active: route.name === p.name, to: { name: p.name, query: Object.keys(route.query).length ? queryOf(rangeOf(route.query)) : {} } })),
);
</script>

<template><UNavigationMenu :items="items" aria-label="Reports" class="border-b border-default" /></template>

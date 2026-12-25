<script setup lang="ts">
const pages = [
  { name: 'settings', label: 'Shop' },
  { name: 'shipping', label: 'Shipping' },
  { name: 'taxes', label: 'Taxes' },
  { name: 'emails', label: 'Emails' },
  { name: 'access', label: 'Access' },
] as const;
const items = pages.map((p) => ({ label: p.label, to: { name: p.name }, exact: true }));
</script>

<template><UNavigationMenu :items="items" aria-label="Settings" class="border-b border-default" /></template>

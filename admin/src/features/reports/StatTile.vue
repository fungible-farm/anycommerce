<script setup lang="ts">
defineProps<{ label: string; value: string; /** Against the period before. */ change?: string | null; note?: string }>();
</script>

<template>
  <div class="rounded-lg border border-default p-4">
    <div class="text-sm">{{ label }}</div>
    <div class="text-2xl font-semibold text-highlighted">{{ value }}</div>
    <div v-if="change || note" class="text-sm">{{ [change, note].filter(Boolean).join(' ') }}</div>
  </div>
</template>

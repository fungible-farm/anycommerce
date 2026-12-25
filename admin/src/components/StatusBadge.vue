<script setup lang="ts">
import { computed } from 'vue';
import { words } from '@/lib/format';

const props = defineProps<{ status: string }>();
const COLOR: Record<string, 'success' | 'warning' | 'error'> = {
  paid: 'success', fulfilled: 'success', active: 'success',
  pending: 'warning', partially_paid: 'warning', unfulfilled: 'warning', partially_fulfilled: 'warning', authorized: 'warning',
  cancelled: 'error', voided: 'error',
};
const color = computed(() => COLOR[props.status] ?? 'neutral');
</script>

<template>
  <UBadge :color="color" variant="outline" class="capitalize text-highlighted">{{ words(status) }}</UBadge>
</template>

<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui';
import type { Schemas } from '@/api/client';
import { where } from './files';

type Row = Schemas['RowError'];
defineProps<{ errors: Row[]; /** With those not listed. */ total: number }>();
const columns: TableColumn<Row>[] = [
  { id: 'line', header: 'Line', cell: ({ row }) => row.original.line },
  { id: 'column', header: 'Column', cell: ({ row }) => where(row.original) },
  { id: 'message', header: 'Problem', cell: ({ row }) => row.original.message },
];
</script>

<template>
  <div>
    <UTable tabindex="0" role="region" aria-label="Problems" class="max-h-96" :data="errors" :columns="columns" :ui="{ td: 'text-default whitespace-normal' }" />
    <p v-if="total > errors.length" class="mt-2">And {{ total - errors.length }} more.</p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import { describe } from './actions';

type Entry = Schemas['AuditEntry'];
const PAGE = 50;
const { busy, error, run } = useTask();
const entries = ref<Entry[]>([]);
const more = ref(false);
const columns: TableColumn<Entry>[] = [
  { id: 'when', header: 'When', cell: ({ row }) => dateTime(row.original.created_at) },
  { accessorKey: 'actor_name', header: 'Who' },
  { id: 'what', header: 'What', cell: ({ row }) => describe(row.original.action) },
  { accessorKey: 'subject', header: 'Detail' },
];

const load = (before?: string) =>
  run(async () => {
    const page = await body(api.GET('/admin/api/v1/audit-log', { params: { query: { limit: PAGE, before } } }));
    entries.value = before ? [...entries.value, ...page] : page;
    more.value = page.length === PAGE;
  });

onMounted(() => load());
</script>

<template>
  <PagePanel id="audit-log" title="Audit log" :error="error">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="busy" @click="load()">Refresh</UButton>
    </template>
    <p>Sign-ins and every change made in this admin or with an API key. Entries cannot be edited.</p>
    <UTable tabindex="0" role="region" aria-label="Audit log entries" :data="entries" :columns="columns" :get-row-id="(e: Entry) => e.id" />
    <UButton v-if="more" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(entries[entries.length - 1]!.id)">Older entries</UButton>
  </PagePanel>
</template>

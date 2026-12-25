<script setup lang="ts">
import { ref } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';

type Collection = Schemas['StaffCollection'];
const router = useRouter();
const { busy, error, run } = useTask();
const collections = ref<Collection[]>();
const title = ref('');
void run(async () => void (collections.value = await body(api.GET('/admin/api/v1/collections'))));
// new ones stay hidden until someone has filled them
const add = () =>
  run(async () => {
    const c = await body(api.POST('/admin/api/v1/collections', { body: { title: title.value.trim(), published: false } }));
    await router.push({ name: 'collection', params: { id: c.id } });
  });
const columns: TableColumn<Collection>[] = [
  { id: 'title', header: 'Collection' }, { id: 'status', header: 'Status' }, { accessorKey: 'product_count', header: 'Products' },
  { id: 'updated', header: 'Changed', cell: ({ row }) => dateTime(row.original.updated_at) },
];
</script>

<template>
  <PagePanel id="collections" title="Collections" :error="error">
    <form v-if="allows('admin')" class="flex items-end gap-3" @submit.prevent="add">
      <UFormField label="New collection"><UInput v-model="title" required maxlength="255" placeholder="Summer prints" /></UFormField>
      <UButton type="submit" icon="i-lucide-plus" :disabled="busy || !title.trim()">Add</UButton>
    </form>
    <UEmpty v-if="collections && !collections.length" icon="i-lucide-layers" title="No collections yet" />
    <UTable v-else-if="collections" tabindex="0" role="region" aria-label="Collections" :data="collections" :columns="columns" :ui="{ td: 'text-default' }">
      <template #title-cell="{ row: { original: c } }"><RouterLink :to="{ name: 'collection', params: { id: c.id } }" class="font-medium text-highlighted underline">{{ c.title }}</RouterLink></template>
      <template #status-cell="{ row: { original: c } }"><StatusBadge :status="c.published ? 'in the store' : 'hidden'" /></template>
    </UTable>
  </PagePanel>
</template>

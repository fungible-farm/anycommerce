<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { useTask } from '@/lib/task';

type Location = Schemas['Location'];
const { busy, error, run } = useTask();
const locations = ref<Location[]>();
const name = ref('');
const reload = async () => void (locations.value = await body(api.GET('/admin/api/v1/locations')));
const change = (work: () => Promise<unknown>) => run(async () => { await work(); await reload(); });
const params = (l: Location) => ({ params: { path: { id: l.id } } });
const add = () => change(async () => { await api.POST('/admin/api/v1/locations', { body: { name: name.value.trim() } }); name.value = ''; });
const patch = (l: Location, b: Schemas['LocationPatch']) => change(() => api.PATCH('/admin/api/v1/locations/{id}', { ...params(l), body: b }));
const rename = (l: Location, to: string) => { if (to.trim() && to.trim() !== l.name) void patch(l, { name: to.trim() }); };
void run(reload);
</script>

<template>
  <PagePanel id="locations" title="Locations" :error="error">
    <p>Stock at a closed location cannot be sold. Orders ship from the default location first.</p>
    <ul v-if="locations" class="divide-y divide-default" aria-label="Locations">
      <li v-for="l in locations" :key="l.id" class="flex flex-wrap items-center gap-3 py-3">
        <UInput :model-value="l.name" maxlength="255" :aria-label="`Name of ${l.name}`" class="w-64" @change="rename(l, ($event.target as HTMLInputElement).value)" />
        <UBadge v-if="l.is_default" color="neutral" variant="outline" class="text-highlighted">Default</UBadge>
        <UBadge v-if="!l.active" color="warning" variant="outline" class="text-highlighted">Closed</UBadge>
        <template v-if="!l.is_default">
          <UButton v-if="l.active" size="sm" color="neutral" variant="outline" :disabled="busy" @click="patch(l, { is_default: true })">Make default</UButton>
          <UButton size="sm" color="neutral" variant="outline" :disabled="busy" @click="patch(l, { active: !l.active })">{{ l.active ? 'Close' : 'Open again' }}</UButton>
          <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="`Delete ${l.name}`" @click="change(() => api.DELETE('/admin/api/v1/locations/{id}', params(l)))" />
        </template>
      </li>
    </ul>
    <form class="flex items-end gap-3" @submit.prevent="add">
      <UFormField label="New location"><UInput v-model="name" required maxlength="255" placeholder="Garage" /></UFormField>
      <UButton type="submit" icon="i-lucide-plus" :disabled="busy || !name.trim()">Add</UButton>
    </form>
  </PagePanel>
</template>

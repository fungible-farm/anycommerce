<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { checkSheet, problemOf, type Sheet } from '@/lib/core';
import { download } from '@/lib/download';
import { count, dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import { DATASETS, datasetOf, exportAll, outcome, units, type Dataset } from './files';
import RowErrors from './RowErrors.vue';

const router = useRouter();
const { busy, error, run } = useTask();
const currency = session.me?.shop.currency ?? 'USD';
const imports = ref<Schemas['Import'][]>();
void run(async () => void (imports.value = await body(api.GET('/admin/api/v1/imports'))));

const status = ref('');
const save = (d: (typeof DATASETS)[number]) =>
  run(async () => {
    status.value = `Exporting ${d.label.toLowerCase()}…`;
    try {
      const csv = await exportAll(d.value, (n) => (status.value = `Exporting ${d.label.toLowerCase()}: ${count(n, 'row')}…`));
      download(`${d.value}-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      status.value = `${d.label} exported.`;
    } catch (e) {
      status.value = '';
      throw e;
    }
  });

// the browser checks a file before it is sent, with the server's own rules
const dataset = ref<Dataset>('products');
const file = ref<File | null>(null);
const text = ref('');
const sheet = ref<Sheet>();
const unusable = ref('');
const about = computed(() => datasetOf(dataset.value)!);
watch([file, dataset], async ([f, d]) => {
  [sheet.value, unusable.value, text.value] = [undefined, '', ''];
  if (!f) return;
  if (f.size > 4 * 1024 * 1024) return void (unusable.value = 'A file has at most 4 MB. Split it.');
  const t = await f.text();
  if (f !== file.value || d !== dataset.value) return;
  text.value = t;
  try {
    sheet.value = checkSheet(d, t, currency);
  } catch (e) {
    unusable.value = problemOf(e);
  }
});
const upload = () =>
  run(async () => {
    const i = await body(api.POST('/admin/api/v1/imports', { body: { dataset: dataset.value, file_name: file.value!.name, csv: text.value } }));
    await router.push({ name: 'import', params: { id: i.id } });
  });
</script>

<template>
  <PagePanel id="files" title="Import and export" :error="error">
    <UCard as="section" aria-label="Export">
      <template #header><h2 class="font-semibold text-highlighted">Export</h2></template>
      <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <li v-for="d in DATASETS" :key="d.value" class="flex flex-col items-start gap-2">
          <p class="grow">{{ d.about }}</p>
          <UButton :icon="d.icon" color="neutral" variant="outline" :disabled="busy" @click="save(d)">Export {{ d.label.toLowerCase() }}</UButton>
        </li>
      </ul>
      <p role="status" class="mt-4 empty:hidden">{{ status }}</p>
    </UCard>

    <UCard as="section" aria-label="Import">
      <template #header><h2 class="font-semibold text-highlighted">Import</h2></template>
      <form class="flex flex-col gap-4" @submit.prevent="upload">
        <UFormField label="What the file holds"><USelect v-model="dataset" :items="DATASETS" class="w-48" /></UFormField>
        <p>Use the columns of an export. A column you leave out stays as it is, an empty cell empties it. Nothing is deleted.</p>
        <UFormField label="CSV file"><UFileUpload v-model="file" accept=".csv,text/csv" icon="i-lucide-file-spreadsheet" label="Drop a CSV file here" description="Up to 4 MB and 20,000 rows" layout="list" class="w-full" /></UFormField>
        <UAlert v-if="unusable" role="alert" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="unusable" :ui="{ title: 'text-highlighted' }" />
        <template v-if="sheet">
          <p data-testid="preview">{{ count(sheet.rows, 'row') }}, {{ units({ dataset, units: sheet.units }) }} to import, {{ count(sheet.errors.length, 'problem') }}.</p>
          <p v-if="sheet.ignored.length">Not used: {{ sheet.ignored.join(', ') }}.</p>
          <RowErrors v-if="sheet.errors.length" :errors="sheet.errors.slice(0, 100)" :total="sheet.errors.length" />
          <UAlert v-if="about.warning" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="about.warning" :ui="{ title: 'text-highlighted' }" />
          <div><UButton type="submit" icon="i-lucide-upload" :disabled="busy || !sheet.units">Upload and check</UButton></div>
        </template>
      </form>
    </UCard>

    <UCard v-if="imports?.length" as="section" aria-label="Imports">
      <template #header><h2 class="font-semibold text-highlighted">Imports</h2></template>
      <ul class="divide-y divide-default">
        <li v-for="i in imports" :key="i.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
          <RouterLink :to="{ name: 'import', params: { id: i.id } }" class="font-medium text-highlighted underline">{{ i.file_name }}</RouterLink>
          <span>{{ datasetOf(i.dataset)?.label }}</span>
          <span class="grow">{{ outcome(i) }}</span>
          <span>{{ i.author }}</span>
          <span>{{ dateTime(i.created_at) }}</span>
        </li>
      </ul>
    </UCard>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { count, dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import { datasetOf, outcome, progress, units } from './files';
import RowErrors from './RowErrors.vue';

const props = defineProps<{ id: string }>();
const { busy, error, run } = useTask();
const page = ref<Schemas['ImportPage']>();
const path = { params: { path: { id: props.id } } };
let left = false;
onBeforeUnmount(() => (left = true));

/** Each call applies the next batch. When the page closes, the server's worker goes on. */
const go = () =>
  run(async () => {
    do {
      const before = page.value;
      page.value = await body(api.POST('/admin/api/v1/imports/{id}/run', path));
      // another pass has it in hand
      if (before && progress(before) === progress(page.value) && before.changed + before.unchanged + before.failed === page.value.changed + page.value.unchanged + page.value.failed)
        await new Promise((r) => setTimeout(r, 1000));
    } while (page.value.status === 'running' && !left);
  });
void run(async () => void (page.value = await body(api.GET('/admin/api/v1/imports/{id}', path)))).then(() => {
  if (page.value?.status === 'running') void go();
});
const about = computed(() => datasetOf(page.value?.dataset ?? ''));
</script>

<template>
  <PagePanel id="import" :title="page?.file_name ?? 'Import'" :error="error">
    <template #actions><UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" :to="{ name: 'files' }">All files</UButton></template>
    <template v-if="page">
      <UCard as="section" aria-label="Import">
        <template #header><h2 class="font-semibold text-highlighted">{{ about?.label }}: {{ units(page) }} from {{ count(page.rows, 'row') }}</h2></template>
        <div class="flex flex-col gap-4">
          <p role="status" class="font-medium text-highlighted" data-testid="outcome">{{ outcome(page) }}</p>
          <UProgress v-if="page.status === 'running'" :model-value="progress(page)" :max="100" aria-label="Import" />
          <p v-if="page.status === 'running'">You can close this page. The server finishes the import, but more slowly.</p>
          <template v-if="page.status === 'checked'">
            <p>Nothing has changed yet. {{ page.error_count ? `The ${count(page.error_count, 'problem')} below will be left out.` : '' }}</p>
            <UAlert v-if="about?.warning" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="about.warning" :ui="{ title: 'text-highlighted' }" />
          </template>
          <div v-if="page.status !== 'done' && (page.status === 'checked' || !busy)" class="flex gap-2">
            <UButton icon="i-lucide-play" :disabled="busy || !page.units" @click="go">{{ page.status === 'checked' ? `Import ${units(page)}` : 'Go on' }}</UButton>
          </div>
          <p>Uploaded by {{ page.author }}, {{ dateTime(page.created_at) }}<template v-if="page.finished_at">. Finished {{ dateTime(page.finished_at) }}</template>.</p>
          <p v-if="page.ignored_columns.length">Not used: {{ page.ignored_columns.join(', ') }}.</p>
        </div>
      </UCard>
      <UCard v-if="page.errors.length" as="section" aria-label="Problems found">
        <template #header><h2 class="font-semibold text-highlighted">{{ count(page.error_count, 'problem') }}</h2></template>
        <RowErrors :errors="page.errors" :total="page.error_count" />
      </UCard>
    </template>
  </PagePanel>
</template>

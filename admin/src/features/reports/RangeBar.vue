<script setup lang="ts">
// The range of a report, kept in the address bar.
import { computed, reactive, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { isPreset, PERIODS, PRESETS, queryOf, rangeOf, type Period, type Range } from './report';

const props = defineProps<{ /** What the server took. */ from?: string; to?: string; /** Offer rows per day, week or month. */ periods?: boolean }>();
const route = useRoute();
const router = useRouter();
const range = computed(() => rangeOf(route.query));
const go = (r: Range) => router.push({ query: queryOf(r) });
const draft = reactive({ from: '', to: '' });
watch(() => [props.from, props.to], () => Object.assign(draft, { from: props.from ?? '', to: props.to ?? '' }), { immediate: true });
const by = computed({ get: () => range.value.by ?? 'day', set: (v: Period) => void go({ ...range.value, by: v }) });
const items = PERIODS.map((p) => ({ label: `By ${p}`, value: p }));
</script>

<template>
  <div class="flex flex-wrap items-end gap-3">
    <div class="flex flex-wrap gap-1" role="group" aria-label="Range">
      <UButton v-for="p in PRESETS" :key="p.label" :variant="isPreset(p.range, range) ? 'solid' : 'outline'" color="neutral" :aria-pressed="isPreset(p.range, range)" @click="go(p.range)">{{ p.label }}</UButton>
    </div>
    <form class="flex flex-wrap items-end gap-3" @submit.prevent="go({ from: draft.from, to: draft.to, by: range.by })">
      <UFormField label="From"><UInput v-model="draft.from" type="date" required :max="draft.to" /></UFormField>
      <UFormField label="To"><UInput v-model="draft.to" type="date" required :min="draft.from" /></UFormField>
      <UButton type="submit" color="neutral" variant="outline">Show</UButton>
    </form>
    <UFormField v-if="periods" label="Rows"><USelect v-model="by" :items="items" class="w-32" /></UFormField>
  </div>
</template>

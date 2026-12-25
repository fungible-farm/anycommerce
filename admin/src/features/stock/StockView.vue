<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { useRoute, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { pick } from '@/lib/query';
import { useTask } from '@/lib/task';

type Row = Schemas['StockRow'];
const KEYS = ['q', 'location', 'max'] as const;
const ALL = 'all'; // a select item cannot be empty
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
const rows = ref<Row[]>();
const next = ref<string | null>();
const locations = ref<Schemas['Location'][]>([]);
const filters = computed(() => pick(route.query, KEYS));
const text = ref('');
const max = ref('');
const go = (change: Partial<Record<(typeof KEYS)[number], string>>) => router.push({ query: pick({ ...filters.value, ...change }, KEYS) });
const location = computed({ get: () => filters.value.location ?? ALL, set: (v) => void go({ location: v === ALL ? '' : v }) });

let latest = 0;
const load = (after?: string) => {
  const mine = ++latest;
  const f = filters.value;
  return run(async () => {
    const page = await body(
      api.GET('/admin/api/v1/inventory', { params: { query: { limit: 50, after, q: f.q, location_id: f.location, max_available: f.max === undefined ? undefined : Number(f.max) } } }),
    );
    if (mine !== latest) return; // a newer filter is on its way
    rows.value = after ? [...(rows.value ?? []), ...page.items] : page.items;
    next.value = page.next;
  });
};
watch(filters, (f) => { [text.value, max.value] = [f.q ?? '', f.max ?? '']; void load(); }, { immediate: true });
void body(api.GET('/admin/api/v1/locations')).then((l) => (locations.value = l), () => {}); // the filter is a convenience

const at = (r: Row, key: 'committed' | 'incoming') =>
  r.levels.filter((l) => !filters.value.location || l.location_id === filters.value.location).reduce((n, l) => n + l[key], 0);
const columns: TableColumn<Row>[] = [
  { id: 'product', header: 'Product' }, { accessorKey: 'sku', header: 'SKU' }, { id: 'available', header: 'Available' },
  { id: 'committed', header: 'Reserved', cell: ({ row }) => at(row.original, 'committed') }, { id: 'incoming', header: 'On its way', cell: ({ row }) => at(row.original, 'incoming') },
];
</script>

<template>
  <PagePanel id="stock" title="Stock" :error="error">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="busy" @click="load()">Refresh</UButton>
      <UButton v-if="allows('admin')" icon="i-lucide-map-pin" color="neutral" variant="outline" :to="{ name: 'locations' }">Locations</UButton>
    </template>
    <form class="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end" role="search" @submit.prevent="go({ q: text, max: String(max) })">
      <UFormField label="Search"><UInput v-model="text" type="search" icon="i-lucide-search" placeholder="Title or SKU" class="w-full" /></UFormField>
      <UFormField label="Location"><USelect v-model="location" :items="[{ label: 'All locations', value: ALL }, ...locations.map((l) => ({ label: l.name, value: l.id }))]" class="w-full" /></UFormField>
      <UFormField label="At most"><UInput v-model="max" type="number" placeholder="Any number" class="w-full" /></UFormField>
      <UButton type="submit" color="neutral" variant="outline" class="justify-center">Search</UButton>
    </form>
    <UEmpty v-if="rows && !rows.length" icon="i-lucide-warehouse" title="Nothing matches" />
    <UTable v-else-if="rows" tabindex="0" role="region" aria-label="Stock" :data="rows" :columns="columns" :get-row-id="(r: Row) => r.variant_id" :ui="{ td: 'text-default' }">
      <template #product-cell="{ row: { original: r } }">
        <RouterLink :to="{ name: 'stock-item', params: { product: r.product_id }, query: { variant: r.variant_id } }" class="font-medium text-highlighted underline">{{ r.product_title }}</RouterLink>
        <div v-if="r.variant_title !== 'Default'" class="text-sm">{{ r.variant_title }}</div>
      </template>
      <template #available-cell="{ row: { original: r } }">
        <template v-if="!r.tracked">Not tracked</template>
        <span v-else class="font-medium text-highlighted">{{ r.available }}</span>
        <UBadge v-if="r.tracked && r.available <= 0" class="ml-2 text-highlighted" color="warning" variant="outline">{{ r.allow_backorder ? 'Backorder' : 'Sold out' }}</UBadge>
      </template>
    </UTable>
    <UButton v-if="next" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(next)">More</UButton>
  </PagePanel>
</template>

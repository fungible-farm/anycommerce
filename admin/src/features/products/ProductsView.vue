<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { useRoute, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import type { paths } from '@/api/schema';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney } from '@/lib/core';
import { count, words } from '@/lib/format';
import { pick } from '@/lib/query';
import { useTask } from '@/lib/task';
import BulkPrices from './BulkPrices.vue';

type Product = Schemas['Product'];
type Status = Schemas['ProductStatus'];
type Query = NonNullable<paths['/admin/api/v1/products']['get']['parameters']['query']>;
const KEYS = ['q', 'status', 'vendor', 'product_type', 'tag', 'sort'] as const;
const PAGE = 50;
const MOST = 250; // products in one bulk edit, all or nothing
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
const products = ref<Product[]>([]);
const total = ref(0);
const next = ref<string | null>();
const loaded = ref(false);
const facets = ref<Schemas['ProductFacets']>({ vendors: [], product_types: [], tags: [] });
const canEdit = computed(() => allows('admin'));
const currency = computed(() => session.me!.shop.currency);

// ---- filters
const filters = computed(() => pick(route.query, KEYS));
const text = ref('');
const go = (change: Partial<Record<(typeof KEYS)[number], string>>) => router.push({ query: pick({ ...filters.value, ...change }, KEYS) });
const ANY = 'any'; // a select item cannot be empty
const choice = (key: (typeof KEYS)[number]) => computed({ get: () => filters.value[key] ?? ANY, set: (v: string) => void go({ [key]: v === ANY ? '' : v }) });
const selects = reactive({ status: choice('status'), vendor: choice('vendor'), product_type: choice('product_type'), tag: choice('tag'), sort: choice('sort') });
const options = (any: string, values: string[]) => [{ label: any, value: ANY }, ...values.map((value) => ({ label: value, value }))];
const STATUSES: Status[] = ['active', 'draft', 'archived'];
const STATUS = [{ label: 'Any status', value: ANY }, ...STATUSES.map((value) => ({ label: words(value), value }))];
const SORT = [{ label: 'Newest first', value: ANY }, { label: 'Oldest first', value: 'oldest' }, { label: 'By title', value: 'title' }];

// ---- list
let latest = 0;
const load = (after?: string) => {
  const mine = ++latest;
  return run(async () => {
    const page = await body(api.GET('/admin/api/v1/products', { params: { query: { limit: PAGE, after, ...(filters.value as Query) } } }));
    if (mine !== latest) return; // a newer filter is on its way
    products.value = after ? [...products.value, ...page.items] : page.items;
    total.value = page.total;
    next.value = page.next;
    loaded.value = true;
  });
};
const picked = ref<Record<string, boolean>>({});
const chosen = computed(() => products.value.filter((p) => picked.value[p.id]));
watch(
  filters,
  (f) => {
    text.value = f.q ?? '';
    picked.value = {};
    pricing.value = false;
    void load();
  },
);
const refresh = async () => {
  await load();
  facets.value = await body(api.GET('/admin/api/v1/products/facets')).catch(() => facets.value); // filters are a convenience
};
const allPicked = computed(() => (chosen.value.length === 0 ? false : chosen.value.length === products.value.length ? true : 'indeterminate'));
const pickAll = (on: boolean | 'indeterminate') => (picked.value = on === true ? Object.fromEntries(products.value.map((p) => [p.id, true])) : {});

const columns: TableColumn<Product>[] = [
  { id: 'pick' }, { id: 'title', header: 'Product' }, { id: 'status', header: 'Status' }, { id: 'price', header: 'Price' }, { id: 'stock', header: 'Stock' },
  { accessorKey: 'product_type', header: 'Type' }, { accessorKey: 'vendor', header: 'Vendor' }, { id: 'tags', header: 'Tags' },
];
const price = (p: Product) => {
  const by = [...p.variants].sort((a, b) => a.price.amount_minor - b.price.amount_minor);
  const [low, high] = [by[0]!.price, by[by.length - 1]!.price];
  return low.amount_minor === high.amount_minor ? formatMoney(low) : `${formatMoney(low)} – ${formatMoney(high)}`;
};
const stock = (p: Product) => {
  const held = p.variants.map((v) => v.available).filter((n) => n != null);
  return held.length ? held.reduce((a, b) => a + b, 0) : 'Not tracked';
};

// ---- bulk edits: all or nothing, on what is selected
const pricing = ref(false);
const tag = ref('');
const done = ref('');
async function bulk(edit: Omit<Schemas['BulkEdit'], 'product_ids'>, says: (n: string) => string) {
  if (busy.value) return;
  const ids = chosen.value.map((p) => p.id);
  done.value = '';
  await run(async () => void (await api.POST('/admin/api/v1/products/bulk', { body: { product_ids: ids, ...edit } })));
  if (error.value) return;
  done.value = says(count(ids.length, 'product'));
  pricing.value = false;
  tag.value = '';
  await refresh();
}
const setStatus = (status: Status) => bulk({ status }, (n) => `${n} now ${status}.`);
const addTag = () => tag.value.trim() && bulk({ add_tags: [tag.value.trim()] }, (n) => `${n} tagged “${tag.value.trim()}”.`);
const removeTag = () => tag.value.trim() && bulk({ remove_tags: [tag.value.trim()] }, (n) => `Tag “${tag.value.trim()}” removed from ${n}.`);
const setPrices = (prices: Schemas['PriceEdit'][]) => bulk({ prices }, () => `${count(prices.length, 'price')} changed.`);

text.value = filters.value.q ?? '';
void refresh();
</script>

<template>
  <PagePanel id="products" title="Products" :error="error">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="busy" @click="refresh">Refresh</UButton>
      <UButton v-if="canEdit" icon="i-lucide-plus" :to="{ name: 'new-product' }">New product</UButton>
    </template>

    <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] lg:items-end" role="search" @submit.prevent="go({ q: text })">
      <UFormField label="Search"><UInput v-model="text" type="search" icon="i-lucide-search" placeholder="Title, description or SKU" class="w-full" /></UFormField>
      <UFormField label="Status"><USelect v-model="selects.status" :items="STATUS" class="w-full capitalize" /></UFormField>
      <UFormField label="Vendor"><USelect v-model="selects.vendor" :items="options('Any vendor', facets.vendors)" class="w-full" /></UFormField>
      <UFormField label="Type"><USelect v-model="selects.product_type" :items="options('Any type', facets.product_types)" class="w-full" /></UFormField>
      <UFormField label="Tag"><USelect v-model="selects.tag" :items="options('Any tag', facets.tags)" class="w-full" /></UFormField>
      <UFormField label="Order"><USelect v-model="selects.sort" :items="SORT" class="w-full" /></UFormField>
      <UButton type="submit" color="neutral" variant="outline" class="justify-center">Search</UButton>
    </form>

    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <div v-if="chosen.length" class="flex flex-wrap items-center gap-3 rounded-md border border-default p-3" role="group" aria-label="Selected products">
      <span class="font-medium text-highlighted">{{ count(chosen.length, 'product') }} selected</span>
      <span v-if="chosen.length > MOST">Select at most {{ MOST }} at a time.</span>
      <template v-else>
        <UButton v-for="s in STATUSES" :key="s" size="sm" color="neutral" variant="outline" :disabled="busy" @click="setStatus(s)">Set {{ s }}</UButton>
        <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-badge-dollar-sign" :disabled="busy" @click="pricing = !pricing">Change prices</UButton>
        <form class="flex gap-2" @submit.prevent="addTag">
          <UInput v-model="tag" size="sm" placeholder="Tag" aria-label="Tag" />
          <UButton type="submit" size="sm" color="neutral" variant="outline" :disabled="busy">Add tag</UButton>
          <UButton size="sm" color="neutral" variant="outline" :disabled="busy" @click="removeTag">Remove tag</UButton>
        </form>
      </template>
    </div>
    <BulkPrices v-if="pricing && chosen.length && chosen.length <= MOST" :products="chosen" :currency="currency" :busy="busy" @apply="setPrices" @close="pricing = false" />

    <UEmpty v-if="loaded && !products.length" icon="i-lucide-tag" :title="Object.keys(filters).length ? 'No product matches' : 'No products yet'" />
    <template v-else-if="loaded">
      <p>{{ count(total, 'product') }}</p>
      <UTable tabindex="0" role="region" aria-label="Products" :data="products" :columns="columns" :get-row-id="(p: Product) => p.id" :column-visibility="{ pick: canEdit }" :ui="{ td: 'text-default' }">
        <template #pick-header><UCheckbox :model-value="allPicked" aria-label="Select all" @update:model-value="pickAll" /></template>
        <template #pick-cell="{ row: { original: p } }"><UCheckbox :model-value="!!picked[p.id]" :aria-label="`Select ${p.title}`" @update:model-value="(v) => (picked[p.id] = v === true)" /></template>
        <template #title-cell="{ row: { original: p } }">
          <span class="flex items-center gap-3">
            <img v-if="p.media[0]" :src="p.media[0].thumbnail_url" alt="" class="size-10 rounded object-contain">
            <UIcon v-else name="i-lucide-image-off" class="m-2.5 size-5" />
            <RouterLink :to="{ name: 'product', params: { id: p.id } }" class="font-medium text-highlighted underline">{{ p.title }}</RouterLink>
          </span>
        </template>
        <template #status-cell="{ row: { original: p } }"><StatusBadge :status="p.status" /></template>
        <template #price-cell="{ row: { original: p } }">{{ price(p) }}</template>
        <template #stock-cell="{ row: { original: p } }">{{ stock(p) }}</template>
        <template #tags-cell="{ row: { original: p } }"><span class="flex flex-wrap gap-1.5"><UBadge v-for="t in p.tags" :key="t" color="neutral" variant="soft" class="text-highlighted">{{ t }}</UBadge></span></template>
      </UTable>
      <UButton v-if="next" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(next)">More products</UButton>
    </template>
  </PagePanel>
</template>

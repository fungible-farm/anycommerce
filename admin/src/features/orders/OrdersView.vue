<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { useRoute, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney } from '@/lib/core';
import { each, type Failure } from '@/lib/each';
import { count, dateTime, words } from '@/lib/format';
import { useTask } from '@/lib/task';
import { forget, PRESETS, read, same, save, saved, toApi, type Filters } from './filters';

type Order = Schemas['StaffOrder'];
const PAGE = 50;
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
const orders = ref<Order[]>([]);
const more = ref(false);
const loaded = ref(false);

// ---- filters: the address bar is the truth, `draft` is what is being typed
const filters = computed(() => read(route.query));
const draft = reactive<Filters>({});
const go = (f: Filters) => router.push({ query: read(f as Record<string, string>) });
const ANY = 'any'; // a select item cannot be empty
const choice = (key: keyof Filters) =>
  computed({ get: () => draft[key] || ANY, set: (v: string) => void go({ ...draft, [key]: v === ANY ? '' : v }) });
const financial = choice('financial_status');
const fulfillment = choice('fulfillment_status');
const options = (any: string, values: string[]) => [{ label: any, value: ANY }, ...values.map((value) => ({ label: words(value), value }))];
const FINANCIAL = options('Any payment', ['pending', 'authorized', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'voided']);
const FULFILLMENT = options('Any shipping', ['unfulfilled', 'partially_fulfilled', 'fulfilled']);
const views = computed(() => [...PRESETS, ...saved.value]);
const isView = computed(() => views.value.some((v) => same(v.filters, filters.value)));
const isSaved = computed(() => saved.value.find((v) => same(v.filters, filters.value))?.name);
const viewName = ref('');
const saveView = () => {
  const name = viewName.value.trim();
  if (!name || PRESETS.some((p) => p.name === name)) return;
  save(name, filters.value);
  viewName.value = '';
};

// ---- list
let latest = 0;
const load = (before?: string) => {
  const mine = ++latest;
  return run(async () => {
    const page = await body(api.GET('/admin/api/v1/orders', { params: { query: { limit: PAGE, before, ...toApi(filters.value) } } }));
    if (mine !== latest) return; // a newer filter is on its way
    orders.value = before ? [...orders.value, ...page] : page;
    more.value = page.length === PAGE;
    loaded.value = true;
  });
};
const picked = ref<Record<string, boolean>>({});
const chosen = computed(() => orders.value.filter((o) => picked.value[o.id]));
watch(
  filters,
  (f) => {
    for (const k of ['q', 'tag', 'status', 'fulfillment_status', 'financial_status', 'from', 'to'] as const) draft[k] = f[k] ?? '';
    picked.value = {};
    void load();
  },
  { immediate: true },
);

const columns: TableColumn<Order>[] = [
  { id: 'pick' },
  { id: 'number', header: 'Order' },
  { id: 'placed', header: 'Placed', cell: ({ row }) => dateTime(row.original.created_at) },
  { id: 'customer', header: 'Customer' },
  { id: 'status', header: 'Status' },
  { id: 'items', header: 'Items', cell: ({ row }) => row.original.lines.reduce((n, l) => n + l.quantity, 0) },
  { id: 'total', header: 'Total', cell: ({ row }) => formatMoney(row.original.total) },
];
const allPicked = computed(() => (chosen.value.length === 0 ? false : chosen.value.length === orders.value.length ? true : 'indeterminate'));
const pickAll = (on: boolean | 'indeterminate') => {
  picked.value = on === true ? Object.fromEntries(orders.value.map((o) => [o.id, true])) : {};
};
const name = (o: Order) => (o.shipping_address ? `${o.shipping_address.first_name} ${o.shipping_address.last_name}`.trim() : '');

// ---- bulk actions
const newTag = ref('');
const result = ref<{ done: string; failed: Failure<Order>[] } | null>(null);
async function bulk(done: (n: string) => string, work: (o: Order) => Promise<Order>) {
  const items = chosen.value;
  result.value = null;
  await run(async () => {
    const failed = await each(items, async (o) => {
      const now = await work(o);
      orders.value = orders.value.map((x) => (x.id === o.id ? now : x));
    });
    result.value = { done: done(count(items.length - failed.length, 'order')), failed };
    picked.value = Object.fromEntries(failed.map((f) => [f.item.id, true])); // what is left to look at
  });
}
// one id per order until it has shipped: pressing again after a lost answer ships once
const shipment = new Map<string, string>();
const ship = () =>
  bulk(
    (n) => `${n} shipped`,
    async (o) => {
      const id = shipment.get(o.id) ?? crypto.randomUUID();
      shipment.set(o.id, id);
      const now = await body(api.POST('/admin/api/v1/orders/{id}/fulfillments', { params: { path: { id: o.id } }, body: { id } }));
      shipment.delete(o.id);
      return now;
    },
  );
const addTag = () => {
  const tag = newTag.value.trim();
  if (!tag) return;
  void bulk(
    (n) => `${n} tagged “${tag}”`,
    (o) => body(api.PATCH('/admin/api/v1/orders/{id}', { params: { path: { id: o.id } }, body: { tags: [...o.tags, tag] } })),
  ).then(() => (newTag.value = ''));
};
const slips = computed(() => ({ name: 'print', params: { paper: 'packing-slip' }, query: { order: chosen.value.map((o) => o.id) } }));
</script>

<template>
  <PagePanel id="orders" title="Orders" :error="error">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="busy" @click="load()">Refresh</UButton>
    </template>

    <nav class="flex flex-wrap items-center gap-2" aria-label="Views">
      <UButton
        v-for="v in views" :key="v.name" size="sm" color="neutral" :variant="same(v.filters, filters) ? 'solid' : 'outline'"
        :aria-current="same(v.filters, filters) ? 'true' : undefined" @click="go(v.filters)"
      >{{ v.name }}</UButton>
      <UButton v-if="isSaved" size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" @click="forget(isSaved)">Forget “{{ isSaved }}”</UButton>
      <form v-if="!isView" class="flex gap-2" @submit.prevent="saveView">
        <UInput v-model="viewName" size="sm" placeholder="Name this view" aria-label="Name this view" />
        <UButton type="submit" size="sm" color="neutral" variant="outline" icon="i-lucide-bookmark">Save</UButton>
      </form>
    </nav>

    <form class="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr_1fr_1fr_auto] lg:items-end" role="search" @submit.prevent="go(draft)">
      <UFormField label="Search"><UInput v-model="draft.q" type="search" icon="i-lucide-search" placeholder="Number, email, name or SKU" class="w-full" /></UFormField>
      <UFormField label="Payment"><USelect v-model="financial" :items="FINANCIAL" class="w-full" /></UFormField>
      <UFormField label="Shipping"><USelect v-model="fulfillment" :items="FULFILLMENT" class="w-full" /></UFormField>
      <UFormField label="Tag"><UInput v-model="draft.tag" class="w-full" /></UFormField>
      <UFormField label="From"><UInput v-model="draft.from" type="date" class="w-full" /></UFormField>
      <UFormField label="To"><UInput v-model="draft.to" type="date" class="w-full" /></UFormField>
      <UButton type="submit" color="neutral" variant="outline" class="justify-center">Search</UButton>
    </form>

    <div v-if="chosen.length" class="flex flex-wrap items-center gap-3 rounded-md border border-default p-3" role="group" aria-label="Selected orders">
      <span class="font-medium text-highlighted">{{ count(chosen.length, 'order') }} selected</span>
      <UButton size="sm" icon="i-lucide-truck" :disabled="busy" @click="ship">Ship</UButton>
      <UButton size="sm" color="neutral" variant="outline" icon="i-lucide-printer" :to="slips">Packing slips</UButton>
      <form class="flex gap-2" @submit.prevent="addTag">
        <UInput v-model="newTag" size="sm" placeholder="Tag" aria-label="Tag to add" />
        <UButton type="submit" size="sm" color="neutral" variant="outline" :disabled="busy">Add tag</UButton>
      </form>
    </div>
    <div v-if="result" role="status">
      <UAlert
        :color="result.failed.length ? 'warning' : 'success'" variant="subtle" :title="result.failed.length ? `${result.done}, ${result.failed.length} failed` : result.done"
        :ui="{ title: 'text-highlighted', description: 'text-highlighted' }" close @update:open="result = null"
      >
        <template v-if="result.failed.length" #description>
          <ul class="list-disc pl-5"><li v-for="f in result.failed" :key="f.item.id">#{{ f.item.number }}: {{ f.message }}</li></ul>
        </template>
      </UAlert>
    </div>

    <UEmpty v-if="loaded && !orders.length" icon="i-lucide-shopping-bag" :title="Object.keys(filters).length ? 'No order matches' : 'No orders yet'" />
    <UTable
      v-else tabindex="0" role="region" aria-label="Orders" :data="orders" :columns="columns" :get-row-id="(o: Order) => o.id"
      :ui="{ td: 'text-default', tr: 'data-[selected=true]:bg-elevated' }"
    >
      <template #pick-header><UCheckbox :model-value="allPicked" aria-label="Select all" @update:model-value="pickAll" /></template>
      <template #pick-cell="{ row }">
        <UCheckbox :model-value="!!picked[row.original.id]" :aria-label="`Select order ${row.original.number}`" @update:model-value="(v) => (picked[row.original.id] = v === true)" />
      </template>
      <template #number-cell="{ row }">
        <RouterLink :to="{ name: 'order', params: { id: row.original.id } }" class="font-medium text-highlighted underline">#{{ row.original.number }}</RouterLink>
      </template>
      <template #customer-cell="{ row }">
        <div>{{ name(row.original) }}</div>
        <div class="text-sm">{{ row.original.email }}</div>
      </template>
      <template #status-cell="{ row }">
        <span class="flex flex-wrap gap-1.5">
          <StatusBadge v-if="row.original.status !== 'open'" :status="row.original.status" />
          <StatusBadge :status="row.original.financial_status" />
          <StatusBadge :status="row.original.fulfillment_status" />
          <UBadge v-for="t in row.original.tags" :key="t" color="neutral" variant="soft" class="text-highlighted">{{ t }}</UBadge>
        </span>
      </template>
    </UTable>
    <UButton v-if="more" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(orders[orders.length - 1]!.id)">Older orders</UButton>
  </PagePanel>
</template>

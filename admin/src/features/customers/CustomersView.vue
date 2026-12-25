<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { useRoute, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { formatMoney } from '@/lib/core';
import { date } from '@/lib/format';
import { useTask } from '@/lib/task';

type Customer = Schemas['StaffCustomer'];
const PAGE = 50;
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
const customers = ref<Customer[]>([]);
const more = ref(false);
const loaded = ref(false);
const currency = session.me?.shop.currency ?? 'USD';

// the address bar is the truth, `draft` is what is being typed
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const filters = computed(() => ({ q: text(route.query.q), tag: text(route.query.tag).toLowerCase(), marketing: route.query.marketing === 'yes' }));
const draft = reactive({ q: '', tag: '', marketing: false });
const go = () => router.push({ query: { ...(draft.q.trim() && { q: draft.q.trim() }), ...(draft.tag.trim() && { tag: draft.tag.trim() }), ...(draft.marketing && { marketing: 'yes' }) } });
const filtered = computed(() => !!(filters.value.q || filters.value.tag || filters.value.marketing));

let latest = 0;
const load = (before?: string) => {
  const mine = ++latest;
  return run(async () => {
    const f = filters.value;
    const query = { limit: PAGE, before, q: f.q || undefined, tag: f.tag || undefined, accepts_marketing: f.marketing || undefined };
    const page = await body(api.GET('/admin/api/v1/customers', { params: { query } }));
    if (mine !== latest) return; // a newer filter is on its way
    customers.value = before ? [...customers.value, ...page] : page;
    more.value = page.length === PAGE;
    loaded.value = true;
  });
};
watch(filters, (f) => { Object.assign(draft, f); void load(); }, { immediate: true });

const name = (c: Customer) => `${c.first_name} ${c.last_name}`.trim();
const columns: TableColumn<Customer>[] = [
  { id: 'customer', header: 'Customer' },
  { id: 'tags', header: 'Tags' },
  { id: 'orders', header: 'Orders', cell: ({ row }) => row.original.orders },
  { id: 'spent', header: 'Spent', cell: ({ row }) => formatMoney({ amount_minor: row.original.spent_minor, currency }) },
  { id: 'last', header: 'Last order', cell: ({ row }) => (row.original.last_order_at ? date(row.original.last_order_at) : '') },
];
</script>

<template>
  <PagePanel id="customers" title="Customers" :error="error">
    <template #actions><UButton icon="i-lucide-plus" :to="{ name: 'new-customer' }">New customer</UButton></template>
    <form class="flex flex-wrap items-end gap-3" role="search" @submit.prevent="go">
      <UFormField label="Search" class="grow"><UInput v-model="draft.q" type="search" icon="i-lucide-search" placeholder="Name, email or phone" class="w-full" /></UFormField>
      <UFormField label="Tag"><UInput v-model="draft.tag" class="w-40" /></UFormField>
      <UCheckbox v-model="draft.marketing" label="Accepts marketing" class="pb-2" />
      <UButton type="submit" color="neutral" variant="outline">Search</UButton>
    </form>
    <UEmpty v-if="loaded && !customers.length" icon="i-lucide-users" :title="filtered ? 'No customer matches' : 'No customers yet'" />
    <UTable v-else tabindex="0" role="region" aria-label="Customers" :data="customers" :columns="columns" :get-row-id="(c: Customer) => c.id" :ui="{ td: 'text-default' }">
      <template #customer-cell="{ row: { original: c } }">
        <RouterLink :to="{ name: 'customer', params: { id: c.id } }" class="font-medium text-highlighted underline">{{ name(c) || c.email }}</RouterLink>
        <div v-if="name(c)" class="text-sm">{{ c.email }}</div>
      </template>
      <template #tags-cell="{ row }">
        <span class="flex flex-wrap gap-1.5"><UBadge v-for="t in row.original.tags" :key="t" color="neutral" variant="soft" class="text-highlighted">{{ t }}</UBadge></span>
      </template>
    </UTable>
    <UButton v-if="more" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(customers[customers.length - 1]!.id)">Older customers</UButton>
  </PagePanel>
</template>

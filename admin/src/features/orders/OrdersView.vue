<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney, orderActions } from '@/lib/core';
import { dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';

type Order = Schemas['Order'];
const PAGE = 25;
const { busy, error, run } = useTask();
const orders = ref<Order[]>([]);
const more = ref(false);
const loaded = ref(false);
const tracking = reactive<Record<string, string>>({});

const load = (before?: string) =>
  run(async () => {
    const page = await body(api.GET('/admin/api/v1/orders', { params: { query: { limit: PAGE, before } } }));
    orders.value = before ? [...orders.value, ...page] : page;
    more.value = page.length === PAGE;
    loaded.value = true;
  });

const ship = (o: Order) =>
  run(async () => {
    const shipped = await body(
      api.POST('/admin/api/v1/orders/{id}/fulfill', { params: { path: { id: o.id } }, body: { tracking: (tracking[o.id] ?? '').trim() || null } }),
    );
    orders.value = orders.value.map((x) => (x.id === o.id ? shipped : x));
  });

const lines = (a: Schemas['Address']) =>
  [`${a.first_name} ${a.last_name}`, a.company, a.line1, a.line2, `${a.city} ${a.region} ${a.postal_code}`, a.country, a.phone]
    .map((l) => (l ?? '').trim())
    .filter(Boolean);

onMounted(() => load());
</script>

<template>
  <PagePanel id="orders" title="Orders" :error="error">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" :loading="busy" @click="load()">Refresh</UButton>
    </template>

    <UEmpty v-if="loaded && !orders.length" icon="i-lucide-shopping-bag" title="No orders yet" />
    <UCard v-for="o in orders" :key="o.id" as="article" :aria-label="`Order ${o.number}`" data-testid="admin-order">
      <template #header>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 class="font-semibold text-highlighted">#{{ o.number }}</h2>
          <time :datetime="o.created_at" class="text-sm">{{ dateTime(o.created_at) }}</time>
          <span class="flex flex-wrap gap-2" data-testid="admin-status">
            <StatusBadge :status="o.financial_status" />
            <StatusBadge :status="o.fulfillment_status" />
            <StatusBadge v-if="o.status !== 'open'" :status="o.status" />
          </span>
          <span class="ml-auto font-semibold text-highlighted">{{ formatMoney(o.total) }}</span>
        </div>
      </template>
      <div class="grid gap-4 sm:grid-cols-[3fr_2fr]">
        <ul class="list-disc pl-5">
          <li v-for="l in o.lines" :key="l.id">
            {{ l.quantity }} × {{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template>
            <small v-if="l.sku" class="ml-1">{{ l.sku }}</small>
          </li>
        </ul>
        <address class="not-italic">
          <template v-if="o.shipping_address"><div v-for="(l, i) in lines(o.shipping_address)" :key="i">{{ l }}</div></template>
          <a class="underline" :href="`mailto:${o.email}`">{{ o.email }}</a>
        </address>
      </div>
      <template v-if="!orderActions(o).fulfill" #footer>
        <form class="flex flex-wrap items-end gap-3" data-testid="ship" @submit.prevent="ship(o)">
          <UFormField label="Tracking number (optional)" class="grow">
            <UInput v-model="tracking[o.id]" autocomplete="off" class="w-full" />
          </UFormField>
          <UButton type="submit" :disabled="busy">{{ o.financial_status === 'paid' ? 'Mark shipped' : 'Mark shipped, unpaid' }}</UButton>
        </form>
      </template>
    </UCard>
    <UButton v-if="more" class="self-center" color="neutral" variant="outline" :disabled="busy" @click="load(orders[orders.length - 1]!.id)">Older orders</UButton>
  </PagePanel>
</template>

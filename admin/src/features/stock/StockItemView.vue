<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { dateTime, words } from '@/lib/format';
import { useTask } from '@/lib/task';

const props = defineProps<{ product: string }>();
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
const rows = ref<Schemas['StockRow'][]>([]);
const locations = ref<Schemas['Location'][]>([]);
const view = ref<Schemas['InventoryView']>();
const done = ref('');
const variant = computed({
  get: () => (typeof route.query.variant === 'string' ? route.query.variant : rows.value[0]?.variant_id),
  set: (v) => void router.replace({ query: { variant: v } }),
});
const row = computed(() => rows.value.find((r) => r.variant_id === variant.value));
const place = (id: string) => locations.value.find((l) => l.id === id)?.name ?? 'Deleted location';

type Kind = 'received' | 'correction' | 'count';
const KINDS: { label: string; value: Kind }[] = [
  { label: 'Received goods', value: 'received' }, { label: 'Add or take away', value: 'correction' }, { label: 'Counted: set the number', value: 'count' },
];
const form = reactive({ kind: 'correction' as Kind, location: '', number: '', why: '' });
const level = computed(() => view.value?.levels.find((l) => l.location_id === form.location)?.available ?? 0);
const after = computed(() => (form.number === '' ? undefined : form.kind === 'count' ? Number(form.number) : level.value + Number(form.number)));

const loadView = async (id: string) => void (view.value = await body(api.GET('/admin/api/v1/variants/{id}/inventory', { params: { path: { id } } })));
watch(
  () => props.product,
  (product_id) =>
    run(async () => {
      const [stock, l] = await Promise.all([body(api.GET('/admin/api/v1/inventory', { params: { query: { product_id, limit: 250 } } })), body(api.GET('/admin/api/v1/locations'))]);
      [rows.value, locations.value] = [stock.items, l];
      form.location = l.find((x) => x.is_default)?.id ?? l[0]?.id ?? '';
    }),
  { immediate: true },
);
watch(variant, (id) => { done.value = ''; if (id) void run(() => loadView(id)); }, { immediate: true });

async function change() {
  const id = variant.value;
  if (busy.value || !id) return;
  const [n, reference, location_id] = [Number(form.number), form.why.trim(), form.location];
  done.value = '';
  await run(async () => {
    const params = { path: { id } };
    const now = await body(
      form.kind === 'count'
        ? api.PUT('/admin/api/v1/variants/{id}/inventory', { params, body: { available: n, location_id, reference } })
        : api.POST('/admin/api/v1/variants/{id}/inventory/adjustments', { params, body: { delta: n, reason: form.kind, location_id, reference } }),
    );
    await loadView(id);
    [form.number, form.why] = ['', ''];
    done.value = `${now.available} available at ${place(location_id)}.`;
  });
}
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
/** A checkout or a parcel is not a correction, and says which order. */
const who = (a: Schemas['Adjustment']) => a.actor ?? 'The store';
</script>

<template>
  <PagePanel id="stock-item" :title="row ? `Stock of ${row.product_title}` : 'Stock'" :error="error">
    <template #actions><UButton color="neutral" variant="ghost" icon="i-lucide-tag" :to="{ name: 'product', params: { id: product } }">Product</UButton></template>
    <UFormField v-if="rows.length > 1" label="Variant"><USelect v-model="variant" :items="rows.map((r) => ({ label: r.sku ? `${r.variant_title} (${r.sku})` : r.variant_title, value: r.variant_id }))" class="w-72" /></UFormField>
    <p v-if="row && !row.tracked">Stock of this variant is not tracked: it can always be bought. Turn tracking on in the product.</p>

    <div v-if="view" class="grid items-start gap-6 lg:grid-cols-[1fr_2fr]">
      <div class="flex flex-col gap-6">
        <UCard as="section" aria-label="Levels">
          <template #header><h2 class="font-semibold text-highlighted">Now</h2></template>
          <p v-if="!view.levels.length">No stock anywhere yet.</p>
          <dl class="flex flex-col gap-3">
            <div v-for="l in view.levels" :key="l.location_id">
              <dt class="font-medium text-highlighted">{{ place(l.location_id) }}</dt>
              <dd>{{ l.available }} available, {{ l.committed }} reserved for orders<template v-if="l.incoming">, {{ l.incoming }} on its way</template></dd>
            </div>
          </dl>
        </UCard>
        <UCard as="section" aria-label="Change stock">
          <template #header><h2 class="font-semibold text-highlighted">Change stock</h2></template>
          <form class="flex flex-col gap-3" @submit.prevent="change">
            <UFormField label="What happened"><USelect v-model="form.kind" :items="KINDS" class="w-full" /></UFormField>
            <UFormField v-if="locations.length > 1" label="Location"><USelect v-model="form.location" :items="locations.map((l) => ({ label: l.name, value: l.id }))" class="w-full" /></UFormField>
            <UFormField :label="form.kind === 'count' ? 'Counted' : 'Quantity'" :hint="after === undefined ? `now ${level}` : `${level} → ${after}`" :ui="{ hint: 'text-default' }">
              <UInput :model-value="form.number" type="number" step="1" :min="form.kind === 'received' ? 1 : form.kind === 'count' ? 0 : undefined" required class="w-full" @update:model-value="(v) => (form.number = String(v ?? ''))" />
            </UFormField>
            <UFormField label="Why" :required="form.kind !== 'received'"><UInput v-model="form.why" :required="form.kind !== 'received'" maxlength="500" placeholder="Two were damaged" class="w-full" /></UFormField>
            <UButton type="submit" class="self-start" :disabled="busy">Save</UButton>
          </form>
          <p role="status" class="mt-3 text-highlighted empty:hidden">{{ done }}</p>
        </UCard>
      </div>

      <UCard as="section" aria-label="History">
        <template #header><h2 class="font-semibold text-highlighted">History</h2></template>
        <p v-if="!view.history.length">Nothing has happened yet.</p>
        <ol class="divide-y divide-default">
          <li v-for="a in view.history" :key="a.id" class="flex justify-between gap-4 py-2">
            <div class="min-w-0">
              <div class="text-highlighted"><span class="capitalize">{{ words(a.reason) }}</span><template v-if="a.reference">: <span class="break-words">{{ a.reference }}</span></template></div>
              <div class="text-sm">{{ who(a) }}, <time :datetime="a.created_at">{{ dateTime(a.created_at) }}</time><template v-if="locations.length > 1">, {{ place(a.location_id) }}</template></div>
            </div>
            <div class="shrink-0 text-right">
              <div v-if="a.available_delta" class="font-medium text-highlighted">{{ signed(a.available_delta) }}</div>
              <div v-if="a.committed_delta" class="text-sm">{{ signed(a.committed_delta) }} reserved</div>
            </div>
          </li>
        </ol>
      </UCard>
    </div>
  </PagePanel>
</template>

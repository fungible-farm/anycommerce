<script setup lang="ts">
import { ref } from 'vue';
import type { TableColumn } from '@nuxt/ui';
import { problemOf } from '@/lib/core';
import { regrid, type Option, type Row } from './editor';

defineProps<{ currency: string; readonly: boolean; problem?: { row?: string; message: string } }>();
const options = defineModel<Option[]>('options', { required: true });
const rows = defineModel<Row[]>('rows', { required: true });
const refused = ref<string>();

/** Options and rows change together, or not at all. */
function setOptions(next: Option[]) {
  refused.value = undefined;
  try {
    rows.value = regrid(options.value, rows.value, next);
    options.value = next;
  } catch (e) {
    refused.value = problemOf(e);
  }
}
const add = () => setOptions([...options.value, { key: crypto.randomUUID(), name: ['Size', 'Color'].find((n) => !options.value.some((o) => o.name === n)) ?? '', values: [] }]);
const setValues = (o: Option, values: string[]) => setOptions(options.value.map((x) => (x.key === o.key ? { ...x, values: values.map((v) => v.trim()).filter(Boolean) } : x)));
const rename = (o: Option, name: string) => (options.value = options.value.map((x) => (x.key === o.key ? { ...x, name } : x)));
const edit = (r: Row, change: Partial<Row>) => (rows.value = rows.value.map((x) => (x.key === r.key ? { ...x, ...change } : x)));
/** The first row's value everywhere: ten sizes with one price. */
const copyDown = (field: 'price' | 'compareAt' | 'weight') => (rows.value = rows.value.map((r) => ({ ...r, [field]: rows.value[0]![field] })));
const name = (r: Row) => r.options.join(' / ') || 'this product';

const columns: TableColumn<Row>[] = [
  { id: 'variant', header: 'Variant' }, { id: 'price', header: 'Price' }, { id: 'compareAt', header: 'Before sale' }, { id: 'sku', header: 'SKU' },
  { id: 'barcode', header: 'Barcode' }, { id: 'weight', header: 'Weight (g)' }, { id: 'stock', header: 'Stock' }, { id: 'track', header: 'Track' }, { id: 'backorder', header: 'Sell at zero' }, { id: 'remove' },
];
</script>

<template>
  <UCard as="section" aria-label="Options and variants">
    <template #header><h2 class="font-semibold text-highlighted">Options and variants</h2></template>
    <fieldset class="flex flex-col gap-3" :disabled="readonly">
      <div v-for="(o, i) in options" :key="o.key" class="grid gap-3 sm:grid-cols-[1fr_3fr_auto] sm:items-end">
        <UFormField :label="`Option ${i + 1}`"><UInput :model-value="o.name" placeholder="Size" class="w-full" @update:model-value="(v) => rename(o, String(v))" /></UFormField>
        <UFormField label="Values">
          <UInputTags :model-value="o.values" placeholder="Type and press Enter" add-on-blur class="w-full" :aria-label="`Values of ${o.name || `option ${i + 1}`}`" @update:model-value="(v) => setValues(o, v as string[])" />
        </UFormField>
        <UButton color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Remove option ${o.name || i + 1}`" @click="setOptions(options.filter((x) => x.key !== o.key))" />
      </div>
      <UButton v-if="options.length < 3" class="self-start" color="neutral" variant="outline" icon="i-lucide-plus" @click="add">Add option</UButton>
    </fieldset>
    <p v-if="refused || problem" role="alert" class="mt-3 text-highlighted">{{ refused ?? problem!.message }}</p>

    <UTable class="mt-4" tabindex="0" role="region" aria-label="Variants" :data="rows" :columns="columns" :get-row-id="(r: Row) => r.key" :ui="{ td: 'text-default p-2', th: 'p-2' }">
      <template #price-header>
        Price ({{ currency }})
        <UButton v-if="!readonly && rows.length > 1" size="xs" color="neutral" variant="ghost" icon="i-lucide-arrow-down-to-line" aria-label="Copy the first price to all" @click="copyDown('price')" />
      </template>
      <template #variant-cell="{ row: { original: r } }"><span class="font-medium text-highlighted">{{ r.options.join(' / ') || 'One variant' }}</span></template>
      <template #price-cell="{ row: { original: r } }">
        <UInput :model-value="r.price" inputmode="decimal" autocomplete="off" required :disabled="readonly" :color="problem?.row === r.key ? 'error' : 'primary'" :highlight="problem?.row === r.key" class="w-24" :aria-label="`Price of ${name(r)}`" @update:model-value="(v) => edit(r, { price: String(v) })" />
      </template>
      <template #compareAt-cell="{ row: { original: r } }">
        <UInput :model-value="r.compareAt" inputmode="decimal" autocomplete="off" :disabled="readonly" class="w-24" :aria-label="`Price before the sale of ${name(r)}`" @update:model-value="(v) => edit(r, { compareAt: String(v) })" />
      </template>
      <template #sku-cell="{ row: { original: r } }"><UInput :model-value="r.sku" maxlength="100" :disabled="readonly" class="w-32" :aria-label="`SKU of ${name(r)}`" @update:model-value="(v) => edit(r, { sku: String(v) })" /></template>
      <template #barcode-cell="{ row: { original: r } }"><UInput :model-value="r.barcode" maxlength="100" :disabled="readonly" class="w-32" :aria-label="`Barcode of ${name(r)}`" @update:model-value="(v) => edit(r, { barcode: String(v) })" /></template>
      <template #weight-cell="{ row: { original: r } }"><UInput :model-value="r.weight" type="number" min="0" :disabled="readonly" class="w-24" :aria-label="`Weight of ${name(r)}`" @update:model-value="(v) => edit(r, { weight: Number(v) })" /></template>
      <template #stock-cell="{ row: { original: r } }">
        <template v-if="!r.track">–</template>
        <span v-else-if="r.id">{{ r.available ?? 0 }}</span>
        <UInput v-else :model-value="r.stock" type="number" min="0" :disabled="readonly" class="w-20" :aria-label="`Opening stock of ${name(r)}`" @update:model-value="(v) => edit(r, { stock: Number(v) })" />
      </template>
      <template #track-cell="{ row: { original: r } }"><UCheckbox :model-value="r.track" :disabled="readonly" :aria-label="`Track stock of ${name(r)}`" @update:model-value="(v) => edit(r, { track: v === true })" /></template>
      <template #backorder-cell="{ row: { original: r } }"><UCheckbox :model-value="r.backorder" :disabled="readonly || !r.track" :aria-label="`Sell ${name(r)} when out of stock`" @update:model-value="(v) => edit(r, { backorder: v === true })" /></template>
      <template #remove-cell="{ row: { original: r } }">
        <UButton v-if="!readonly && rows.length > 1" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="`Remove variant ${name(r)}`" @click="rows = rows.filter((x) => x.key !== r.key)" />
      </template>
    </UTable>
  </UCard>
</template>

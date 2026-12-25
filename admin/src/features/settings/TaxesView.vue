<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { countries } from '@/lib/core';
import { parsePercent, percent } from '@/lib/percent';
import { useTask } from '@/lib/task';
import SettingsNav from './SettingsNav.vue';

type Tax = Schemas['TaxRate'];
const { busy, error, run } = useTask();
const taxes = ref<Tax[]>();
const items = countries().map((c) => ({ label: c.name, value: c.code }));
const NAME = new Map(items.map((c) => [c.value, c.label]));
const blank = () => ({ country: '', province: '', rate: '', name: '', shipping_taxable: true });
const form = ref(blank());
const editing = ref<string>();
const at = (id: string) => ({ params: { path: { id } } });
const reload = async () => void (taxes.value = await body(api.GET('/admin/api/v1/tax_rates')));
const edit = (t: Tax) => {
  editing.value = t.id;
  form.value = { country: t.country, province: t.province ?? '', rate: percent(t.rate_bps), name: t.name, shipping_taxable: t.shipping_taxable };
};
const reset = () => {
  editing.value = undefined;
  form.value = blank();
};
const save = () =>
  run(async () => {
    const f = form.value;
    const input = { country: f.country, province: f.province.trim() || null, rate_bps: parsePercent(f.rate), name: f.name.trim(), shipping_taxable: f.shipping_taxable };
    await (editing.value ? api.PUT('/admin/api/v1/tax_rates/{id}', { ...at(editing.value), body: input }) : api.POST('/admin/api/v1/tax_rates', { body: input }));
    reset();
    await reload();
  });
const remove = (t: Tax) => run(async () => { await api.DELETE('/admin/api/v1/tax_rates/{id}', at(t.id)); if (editing.value === t.id) reset(); await reload(); });
void run(reload);
</script>

<template>
  <PagePanel id="taxes" title="Settings" :error="error">
    <SettingsNav />
    <p>Tax is added to the price at checkout, by where the order goes. A country's rate and a region's rate add up.</p>
    <p v-if="taxes && !taxes.length">No tax rates yet, so no tax is charged.</p>
    <ul v-if="taxes?.length" class="divide-y divide-default" aria-label="Tax rates">
      <li v-for="t in taxes" :key="t.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
        <span class="text-highlighted">{{ t.name }}</span>
        <span class="grow">{{ NAME.get(t.country) ?? t.country }}{{ t.province ? `, ${t.province}` : '' }}</span>
        <span>{{ t.shipping_taxable ? 'Goods and shipping' : 'Goods only' }}</span>
        <span class="text-highlighted">{{ percent(t.rate_bps) }} %</span>
        <UButton size="sm" color="neutral" variant="outline" :aria-label="`Edit ${t.name}`" @click="edit(t)">Edit</UButton>
        <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="`Delete ${t.name}`" @click="remove(t)" />
      </li>
    </ul>
    <UCard as="section" :aria-label="editing ? 'Edit tax rate' : 'New tax rate'">
      <template #header><h2 class="font-semibold text-highlighted">{{ editing ? 'Edit tax rate' : 'New tax rate' }}</h2></template>
      <form class="flex flex-wrap items-end gap-4" @submit.prevent="save">
        <UFormField label="Name" required><UInput v-model="form.name" required maxlength="255" placeholder="GST" /></UFormField>
        <UFormField label="Country" required><USelectMenu v-model="form.country" :items="items" value-key="value" placeholder="Choose" class="w-56" /></UFormField>
        <UFormField label="Region code"><UInput v-model="form.province" placeholder="Whole country" class="w-36" /></UFormField>
        <UFormField label="Percent" required><UInput v-model="form.rate" required inputmode="decimal" class="w-24" /></UFormField>
        <USwitch v-model="form.shipping_taxable" label="Tax shipping too" class="pb-2" />
        <UButton type="submit" :disabled="busy || !form.country">Save</UButton>
        <UButton v-if="editing" color="neutral" variant="ghost" @click="reset">Cancel</UButton>
      </form>
    </UCard>
  </PagePanel>
</template>

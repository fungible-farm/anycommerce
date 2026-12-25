<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { countries, formatMoney } from '@/lib/core';
import { useTask } from '@/lib/task';
import PriceCheck from './PriceCheck.vue';
import RateForm from './RateForm.vue';
import SettingsNav from './SettingsNav.vue';
import ZoneForm from './ZoneForm.vue';
import { describeRate } from './rates';

type Zone = Schemas['Zone'];
type Rate = Schemas['Rate'];
const { busy, error, run } = useTask();
const data = ref<{ zones: Zone[]; rates: Rate[]; taxes: Schemas['TaxRate'][] }>();
/** Id of the zone or rate being edited, `zone` = a new zone, `rate:<zone>` = a new rate there. */
const editing = ref('');
const deleting = ref('');
const currency = session.me?.shop.currency ?? 'USD';
const NAME = new Map(countries().map((c) => [c.code, c.name]));

const reload = async () => {
  const [zones, rates, taxes] = await Promise.all([body(api.GET('/admin/api/v1/shipping_zones')), body(api.GET('/admin/api/v1/shipping_rates')), body(api.GET('/admin/api/v1/tax_rates'))]);
  data.value = { zones, rates, taxes };
};
const change = (work: () => Promise<unknown>) =>
  run(async () => {
    await work();
    editing.value = deleting.value = '';
    await reload();
  });
const at = (id: string) => ({ params: { path: { id } } });
const saveZone = (b: Schemas['ZoneInput'], z?: Zone) => change(() => (z ? api.PUT('/admin/api/v1/shipping_zones/{id}', { ...at(z.id), body: b }) : api.POST('/admin/api/v1/shipping_zones', { body: b })));
const saveRate = (b: Schemas['RateInput'], r?: Rate) => change(() => (r ? api.PUT('/admin/api/v1/shipping_rates/{id}', { ...at(r.id), body: b }) : api.POST('/admin/api/v1/shipping_rates', { body: b })));
const places = (z: Zone) => `${z.countries.map((c) => NAME.get(c) ?? c).join(', ')}${z.provinces.length ? `: ${z.provinces.join(', ')}` : ''}`;
void run(reload);
</script>

<template>
  <PagePanel id="shipping" title="Settings" :error="error">
    <template #actions><UButton icon="i-lucide-plus" :disabled="editing === 'zone'" @click="editing = 'zone'">New zone</UButton></template>
    <SettingsNav />
    <UCard v-if="editing === 'zone'"><ZoneForm :busy="busy" @save="saveZone($event)" @cancel="editing = ''" /></UCard>
    <template v-if="data">
      <p v-if="!data.zones.length">No shipping zones yet, so customers pay no shipping. Add a zone, then its rates.</p>
      <UCard v-for="z in data.zones" :key="z.id" as="section" :aria-label="z.name">
        <template #header>
          <ZoneForm v-if="editing === z.id" :zone="z" :busy="busy" @save="saveZone($event, z)" @cancel="editing = ''" />
          <div v-else class="flex flex-wrap items-center gap-3">
            <h2 class="font-semibold text-highlighted">{{ z.name }}</h2>
            <span class="grow">{{ places(z) }}</span>
            <UButton size="sm" color="neutral" variant="outline" :aria-label="`Edit zone ${z.name}`" @click="editing = z.id">Edit</UButton>
            <UButton v-if="deleting !== z.id" size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Delete zone ${z.name}`" @click="deleting = z.id" />
            <UButton v-else size="sm" color="error" variant="outline" class="text-highlighted" :disabled="busy" @click="change(() => api.DELETE('/admin/api/v1/shipping_zones/{id}', at(z.id)))">Delete with its rates</UButton>
          </div>
        </template>
        <ul class="divide-y divide-default" :aria-label="`Rates of ${z.name}`">
          <li v-for="r in data.rates.filter((x) => x.zone_id === z.id)" :key="r.id">
            <RateForm v-if="editing === r.id" :zone="z" :rate="r" :currency="currency" :busy="busy" @save="saveRate($event, r)" @cancel="editing = ''" />
            <div v-else class="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
              <span class="text-highlighted">{{ r.name }}</span>
              <span class="grow">{{ describeRate(r, currency) }}</span>
              <span v-if="r.free_over_minor != null">Free from {{ formatMoney({ amount_minor: r.free_over_minor, currency }) }}</span>
              <span class="text-highlighted">{{ formatMoney({ amount_minor: r.price_minor, currency }) }}</span>
              <UButton size="sm" color="neutral" variant="outline" :aria-label="`Edit rate ${r.name}`" @click="editing = r.id">Edit</UButton>
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="`Delete rate ${r.name}`" @click="change(() => api.DELETE('/admin/api/v1/shipping_rates/{id}', at(r.id)))" />
            </div>
          </li>
        </ul>
        <RateForm v-if="editing === `rate:${z.id}`" :zone="z" :currency="currency" :busy="busy" @save="saveRate($event)" @cancel="editing = ''" />
        <UButton v-else size="sm" color="neutral" variant="outline" icon="i-lucide-plus" class="mt-2" :aria-label="`Add rate to ${z.name}`" @click="editing = `rate:${z.id}`">Add rate</UButton>
      </UCard>
      <PriceCheck v-bind="data" :currency="currency" />
    </template>
  </PagePanel>
</template>

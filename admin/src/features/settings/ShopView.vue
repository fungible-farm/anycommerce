<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { useTask } from '@/lib/task';
import SettingsNav from './SettingsNav.vue';

const { busy, error, run } = useTask();
const form = ref({ name: '', timezone: '', contact_email: '' });
const shop = ref<Schemas['ShopInfo']>();
const domains = ref<Schemas['Domain'][]>([]);
const providers = ref<Schemas['ProviderStatus'][]>([]);
const domain = ref('');
const done = ref('');
const zones = ['UTC', ...Intl.supportedValuesOf('timeZone').filter((z) => z !== 'UTC')];
const NAMES: Record<string, string> = { stripe: 'Stripe', paypal: 'PayPal' };
const show = (s: Schemas['ShopInfo']) => {
  shop.value = s;
  form.value = { name: s.name, timezone: s.timezone, contact_email: s.contact_email ?? '' };
  if (session.me) session.me.shop = s;
};
const loadDomains = async () => void (domains.value = await body(api.GET('/admin/api/v1/domains')));

void run(async () => {
  const [s, p] = await Promise.all([body(api.GET('/admin/api/v1/shop')), body(api.GET('/admin/api/v1/payment-providers')), loadDomains()]);
  show(s);
  providers.value = p;
});
const save = () => {
  done.value = '';
  return run(async () => {
    show(await body(api.PATCH('/admin/api/v1/shop', { body: form.value })));
    done.value = 'Saved.';
  });
};
const add = () => run(async () => { domains.value = await body(api.POST('/admin/api/v1/domains', { body: { domain: domain.value } })); domain.value = ''; });
const remove = (d: string) => run(async () => { await api.DELETE('/admin/api/v1/domains/{domain}', { params: { path: { domain: d } } }); await loadDomains(); });
</script>

<template>
  <PagePanel id="settings" title="Settings" :error="error">
    <SettingsNav />
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <div v-if="shop" class="grid items-start gap-6 lg:grid-cols-2">
      <UCard as="section" aria-label="Shop">
        <template #header><h2 class="font-semibold text-highlighted">Shop</h2></template>
        <form class="flex flex-col gap-4" @submit.prevent="save">
          <UFormField label="Name" required><UInput v-model="form.name" required maxlength="200" class="w-full" /></UFormField>
          <UFormField label="Contact email" help="Customers who answer an email reach this address." :ui="{ help: 'text-default' }"><UInput v-model="form.contact_email" type="email" class="w-full" /></UFormField>
          <UFormField label="Time zone"><USelectMenu v-model="form.timezone" :items="zones" class="w-full" /></UFormField>
          <p>Prices are in {{ shop.currency }}. The currency cannot be changed.</p>
          <UButton type="submit" icon="i-lucide-save" class="self-start" :disabled="busy">Save</UButton>
        </form>
      </UCard>
      <div class="flex flex-col gap-6">
        <UCard as="section" aria-label="Payments">
          <template #header><h2 class="font-semibold text-highlighted">Payments</h2></template>
          <ul class="divide-y divide-default">
            <li v-for="p in providers" :key="p.provider" class="flex flex-wrap items-center gap-3 py-2">
              <span class="grow text-highlighted">{{ NAMES[p.provider] ?? p.provider }}</span>
              <span v-if="!p.enabled">Not set up</span>
              <template v-else>
                <UBadge :color="p.live ? 'success' : 'warning'" variant="outline" class="text-highlighted">{{ p.live ? 'Real money' : 'Test mode' }}</UBadge>
                <UBadge v-if="!p.webhook" color="error" variant="outline" class="text-highlighted">No confirmations: orders stay unpaid</UBadge>
                <span v-if="p.capture_later">Captured by staff</span>
              </template>
            </li>
          </ul>
          <template #footer>The keys are set on the server.</template>
        </UCard>
        <UCard as="section" aria-label="Domains">
          <template #header><h2 class="font-semibold text-highlighted">Domains</h2></template>
          <ul class="divide-y divide-default">
            <li v-for="d in domains" :key="d.domain" class="flex items-center gap-3 py-2">
              <span class="grow">{{ d.domain }}</span>
              <UBadge v-if="d.is_primary" color="neutral" variant="outline" class="text-highlighted">Primary</UBadge>
              <UButton v-else-if="allows('owner')" size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="`Remove ${d.domain}`" @click="remove(d.domain)" />
            </li>
          </ul>
          <template #footer>
            <form v-if="allows('owner')" class="flex items-end gap-3" @submit.prevent="add">
              <UFormField label="New domain" class="grow"><UInput v-model="domain" required placeholder="shop.example.com" class="w-full" /></UFormField>
              <UButton type="submit" icon="i-lucide-plus" :disabled="busy || !domain.trim()">Add</UButton>
            </form>
            <p class="mt-3">The API answers on a new domain at once. Its DNS and certificate are set up with the hosting.</p>
          </template>
        </UCard>
      </div>
    </div>
  </PagePanel>
</template>

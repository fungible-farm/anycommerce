<script setup lang="ts">
import { computed, ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { useTask } from '@/lib/task';
import SettingsNav from './SettingsNav.vue';

const { busy, error, run } = useTask();
const TITLES: Record<string, string> = { order_confirmation: 'Order confirmation', payment_received: 'Payment received', shipped: 'Order shipped' };
const FIELDS = [
  ['{{ order.number }}', 'Order number'],
  ['{{ order.total|money }}', 'Total'],
  ['{{ order.shipping_address.first_name }}', 'First name'],
  ['{{ tracking }}', 'Tracking number (shipped email)'],
  ['{{ shop.name }}', 'Shop name'],
] as const;
const templates = ref<Schemas['EmailTemplate'][]>();
const name = ref('order_confirmation');
const form = ref({ subject: '', message: '' });
const preview = ref<Schemas['EmailPreview']>();
const done = ref('');
const items = Object.entries(TITLES).map(([value, label]) => ({ value, label }));
const current = computed(() => templates.value?.find((t) => t.name === name.value));
const at = () => ({ params: { path: { name: name.value } } });

const look = async () => void (preview.value = await body(api.POST('/admin/api/v1/email-templates/{name}/preview', { ...at(), body: form.value })));
const choose = async (n: string) => {
  name.value = n;
  done.value = '';
  preview.value = undefined;
  const t = current.value!;
  form.value = { subject: t.subject, message: t.message };
  await look();
};
const keep = async (t: Schemas['EmailTemplate'], said: string) => {
  templates.value = templates.value!.map((x) => (x.name === t.name ? t : x));
  await choose(t.name);
  done.value = said;
};
const save = () => run(async () => keep(await body(api.PUT('/admin/api/v1/email-templates/{name}', { ...at(), body: form.value })), 'Saved. The next email uses it.'));
const reset = () => run(async () => keep(await body(api.DELETE('/admin/api/v1/email-templates/{name}', at())), 'Back to the built-in wording.'));
void run(async () => {
  templates.value = await body(api.GET('/admin/api/v1/email-templates'));
  await choose(name.value);
});
</script>

<template>
  <PagePanel id="emails" title="Settings" :error="error">
    <SettingsNav />
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <div v-if="current" class="grid items-start gap-6 lg:grid-cols-2">
      <UCard as="section" aria-label="Wording">
        <form class="flex flex-col gap-4" @submit.prevent="save">
          <UFormField label="Email"><USelect :model-value="name" :items="items" value-key="value" class="w-full" @update:model-value="(n) => run(() => choose(String(n)))" /></UFormField>
          <UFormField label="Subject" required><UInput v-model="form.subject" required maxlength="300" class="w-full" /></UFormField>
          <UFormField label="Message" required help="The items and totals of the order follow by themselves." :ui="{ help: 'text-default' }"><UTextarea v-model="form.message" required maxlength="10000" :rows="8" class="w-full" /></UFormField>
          <div class="flex flex-wrap gap-3">
            <UButton type="submit" icon="i-lucide-save" :disabled="busy">Save</UButton>
            <UButton color="neutral" variant="outline" :disabled="busy" @click="run(look)">Preview</UButton>
            <UButton v-if="current.custom" color="neutral" variant="ghost" :disabled="busy" @click="reset">Use the built-in wording</UButton>
          </div>
        </form>
        <template #footer>
          <p>Filled in for each order:</p>
          <dl class="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <template v-for="[code, what] in FIELDS" :key="code"><dt><code>{{ code }}</code></dt><dd>{{ what }}</dd></template>
          </dl>
        </template>
      </UCard>
      <UCard as="section" aria-label="Preview">
        <template #header><h2 class="font-semibold text-highlighted">Preview with an invented order</h2></template>
        <template v-if="preview">
          <p class="mb-3 text-highlighted" data-testid="subject">{{ preview.subject }}</p>
          <iframe :srcdoc="preview.html" sandbox="" title="The email" class="h-112 w-full rounded border border-default bg-white" />
        </template>
      </UCard>
    </div>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import ProductFinder from '@/components/ProductFinder.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { useTask } from '@/lib/task';
import { blank, stateOf, toForm, toInput } from './discount';

const props = defineProps<{ id?: string }>();
const router = useRouter();
const { busy, error, run } = useTask();
const code = ref<Schemas['DiscountCode']>();
const form = ref(blank());
const products = ref<{ id: string; title: string }[]>([]);
const done = ref('');
const deleting = ref(false);
const readonly = !allows('admin');
const currency = session.me?.shop.currency ?? 'USD';
const kinds = [{ label: 'Percentage', value: 'percentage' }, { label: `Amount in ${currency}`, value: 'fixed' }];
const path = computed(() => ({ path: { id: props.id! } }));

watch(
  () => props.id,
  () =>
    run(async () => {
      if (!props.id || props.id === code.value?.id) return;
      const d = await body(api.GET('/admin/api/v1/discount_codes/{id}', { params: path.value }));
      products.value = await Promise.all(d.product_ids.map((id) => body(api.GET('/admin/api/v1/products/{id}', { params: { path: { id } } }))));
      code.value = d;
      form.value = toForm(d, currency);
    }),
  { immediate: true },
);

const save = () => {
  if (busy.value) return;
  done.value = '';
  void run(async () => {
    const input = toInput(form.value, products.value.map((p) => p.id), currency);
    const d = props.id
      ? await body(api.PUT('/admin/api/v1/discount_codes/{id}', { params: path.value, body: input }))
      : await body(api.POST('/admin/api/v1/discount_codes', { body: input }));
    code.value = d;
    form.value = toForm(d, currency);
    if (!props.id) await router.replace({ name: 'discount', params: { id: d.id } });
    done.value = 'Saved.';
  });
};
const remove = () =>
  run(async () => {
    await api.DELETE('/admin/api/v1/discount_codes/{id}', { params: path.value });
    await router.push({ name: 'discounts' });
  });
</script>

<template>
  <PagePanel id="discount" :title="code?.code ?? 'New discount'" :error="error">
    <template #actions>
      <StatusBadge v-if="code" :status="stateOf(code)" />
      <UButton v-if="!readonly" form="discount-form" type="submit" icon="i-lucide-save" :disabled="busy">Save</UButton>
    </template>
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <form v-if="code || !id" id="discount-form" @submit.prevent="save">
      <fieldset class="grid items-start gap-6 lg:grid-cols-2" :disabled="readonly">
        <UCard as="section" aria-label="Discount">
          <div class="flex flex-col gap-4">
            <UFormField label="Code" required help="Letters, digits, - and _. Capitals do not matter." :ui="{ help: 'text-default' }">
              <UInput v-model="form.code" required maxlength="64" pattern="[A-Za-z0-9_\-]+" autocapitalize="characters" class="w-full" />
            </UFormField>
            <div class="grid grid-cols-2 gap-4">
              <UFormField label="Kind"><USelect v-model="form.kind" :items="kinds" value-key="value" :disabled="readonly" class="w-full" /></UFormField>
              <UFormField :label="form.kind === 'percentage' ? 'Percent off' : 'Amount off'" required><UInput v-model="form.value" required inputmode="decimal" class="w-full" /></UFormField>
            </div>
            <USwitch v-model="form.active" label="Customers can use it" :disabled="readonly" />
          </div>
        </UCard>
        <UCard as="section" aria-label="Limits">
          <div class="flex flex-col gap-4">
            <div class="grid grid-cols-2 gap-4">
              <UFormField label="Uses in total" :help="code ? `${code.usage_count} so far` : 'Empty = no limit'" :ui="{ help: 'text-default' }"><UInput v-model="form.limit" inputmode="numeric" class="w-full" /></UFormField>
              <UFormField :label="`Minimum order (${currency})`"><UInput v-model="form.min" inputmode="decimal" class="w-full" /></UFormField>
              <UFormField label="Starts (your time)"><UInput v-model="form.starts" type="datetime-local" class="w-full" /></UFormField>
              <UFormField label="Ends (your time)"><UInput v-model="form.ends" type="datetime-local" class="w-full" /></UFormField>
            </div>
            <USwitch v-model="form.once_per_customer" label="Once per customer" :disabled="readonly" />
            <USwitch v-model="form.once_per_address" label="Once per shipping address" :disabled="readonly" />
          </div>
        </UCard>
      </fieldset>
    </form>
    <UCard v-if="code || !id" as="section" aria-label="Products">
      <template #header><h2 class="font-semibold text-highlighted">Products</h2></template>
      <p v-if="!products.length">It applies to the whole order. Add products to limit it to them.</p>
      <ul class="divide-y divide-default">
        <li v-for="p in products" :key="p.id" class="flex items-center justify-between gap-3 py-2">
          <RouterLink :to="{ name: 'product', params: { id: p.id } }" class="text-highlighted underline">{{ p.title }}</RouterLink>
          <UButton v-if="!readonly" size="sm" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="`Take ${p.title} out`" @click="products = products.filter((x) => x.id !== p.id)" />
        </li>
      </ul>
      <template v-if="!readonly" #footer><ProductFinder :added="products.map((p) => p.id)" @add="(p) => (products = [...products, p])" /></template>
    </UCard>
    <div v-if="code && !readonly" class="flex flex-wrap items-center gap-3">
      <UButton v-if="!deleting" color="error" variant="outline" class="text-highlighted" @click="deleting = true">Delete discount</UButton>
      <template v-else>
        <p>Orders that used it keep their price.</p>
        <UButton color="error" variant="outline" class="text-highlighted" :disabled="busy" @click="remove">Delete for good</UButton>
        <UButton color="neutral" variant="ghost" @click="deleting = false">Keep it</UButton>
      </template>
    </div>
  </PagePanel>
</template>

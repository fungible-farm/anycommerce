<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { count } from '@/lib/format';
import { useTask } from '@/lib/task';
import { blank, dropped, toForm, toGrid, toPatch, type Problem } from './editor';
import MediaCard from './MediaCard.vue';
import VariantsCard from './VariantsCard.vue';

/** Without an id: a new product. */
const props = defineProps<{ id?: string }>();
const router = useRouter();
const { busy, error, run } = useTask();
const product = ref<Schemas['Product']>();
const form = ref(blank());
const kept = ref(''); // the form as it was loaded or saved
const done = ref('');
const problem = ref<Problem>();
const deleting = ref(false);
const readonly = computed(() => !allows('admin'));
const currency = computed(() => session.me!.shop.currency);
const facets = ref<Schemas['ProductFacets']>({ vendors: [], product_types: [], tags: [] });

async function show(p: Schemas['Product']) {
  const stock = await body(api.GET('/admin/api/v1/inventory', { params: { query: { product_id: p.id, limit: 250 } } }));
  product.value = p;
  form.value = toForm(p, stock.items);
  kept.value = JSON.stringify(form.value);
}
watch(
  () => props.id,
  (id) => {
    [product.value, form.value, done.value, problem.value, deleting.value] = [undefined, blank(), '', undefined, false];
    kept.value = JSON.stringify(form.value);
    if (id) void run(async () => show(await body(api.GET('/admin/api/v1/products/{id}', { params: { path: { id } } }))));
  },
  { immediate: true },
);
void body(api.GET('/admin/api/v1/products/facets')).then((f) => (facets.value = f), () => {}); // suggestions only

const dirty = computed(() => JSON.stringify(form.value) !== kept.value);
const gone = computed(() => dropped(product.value, form.value));
const lost = computed(() => gone.value.reduce((n, v) => n + (v.available ?? 0), 0));
watch(form, () => (problem.value = undefined), { deep: true });

const save = async () => {
  if (busy.value) return;
  done.value = '';
  const { grid, problem: p } = toGrid(form.value, currency.value);
  problem.value = p;
  if (!grid) return;
  const patch = toPatch(form.value);
  const handle = form.value.handle.trim();
  await run(async () => {
    if (!product.value) {
      const made = await body(api.POST('/admin/api/v1/products', { body: { ...patch, handle: handle || null, options: grid.options, variants: grid.variants.map(({ id: _, ...v }) => v) } }));
      kept.value = JSON.stringify(form.value); // nothing left to lose
      await router.replace({ name: 'product', params: { id: made.id } });
      return;
    }
    const path = { id: product.value.id };
    // variants first: they are what the server may refuse
    await api.PUT('/admin/api/v1/products/{id}/options', { params: { path }, body: grid });
    await show(await body(api.PATCH('/admin/api/v1/products/{id}', { params: { path }, body: { ...patch, handle: handle || null } })));
    done.value = 'Saved.';
  });
};
const duplicate = () =>
  run(async () => {
    const copy = await body(api.POST('/admin/api/v1/products/{id}/duplicate', { params: { path: { id: product.value!.id } } }));
    await router.push({ name: 'product', params: { id: copy.id } });
  });
const remove = () =>
  run(async () => {
    await api.DELETE('/admin/api/v1/products/{id}', { params: { path: { id: product.value!.id } } });
    kept.value = JSON.stringify(form.value);
    await router.push({ name: 'products' });
  });

const leaving = ref<(go: boolean) => void>();
onBeforeRouteLeave(() => !dirty.value || new Promise<boolean>((go) => (leaving.value = go)));
const answer = (go: boolean) => {
  leaving.value?.(go);
  leaving.value = undefined;
};
const STATUS = [{ label: 'Draft: only staff see it', value: 'draft' }, { label: 'Active: in the store', value: 'active' }, { label: 'Archived: no longer sold', value: 'archived' }];
</script>

<template>
  <PagePanel id="product" :title="product?.title ?? (id ? 'Product' : 'New product')" :error="error">
    <template #actions>
      <template v-if="product">
        <UButton color="neutral" variant="ghost" icon="i-lucide-warehouse" :to="{ name: 'stock-item', params: { product: product.id } }">Stock</UButton>
        <UButton v-if="!readonly" color="neutral" variant="ghost" icon="i-lucide-copy" :disabled="busy || dirty" @click="duplicate">Duplicate</UButton>
      </template>
      <UButton v-if="!readonly && (product || !id)" form="product-form" type="submit" icon="i-lucide-save" :disabled="busy || !dirty">Save</UButton>
    </template>

    <div v-if="leaving" role="alertdialog" aria-label="Unsaved changes" class="flex flex-wrap items-center gap-3 rounded-md border border-default p-3">
      <span class="text-highlighted">Your changes are not saved.</span>
      <UButton size="sm" @click="answer(false)">Stay</UButton>
      <UButton size="sm" color="neutral" variant="outline" @click="answer(true)">Leave without saving</UButton>
    </div>
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <p v-if="gone.length" class="text-highlighted" data-testid="dropped">Saving deletes {{ count(gone.length, 'variant') }}<template v-if="lost"> and {{ count(lost, 'item') }} in stock</template>.</p>

    <form v-if="product || !id" id="product-form" class="grid items-start gap-6 lg:grid-cols-[2fr_1fr]" @submit.prevent="save">
      <div class="flex min-w-0 flex-col gap-6">
        <UCard as="section" aria-label="Details">
          <fieldset class="flex flex-col gap-4" :disabled="readonly">
            <UFormField label="Title" required><UInput v-model="form.title" required maxlength="255" class="w-full" /></UFormField>
            <UFormField label="Description"><UTextarea v-model="form.description" :rows="6" class="w-full" /></UFormField>
          </fieldset>
        </UCard>
        <MediaCard v-if="product" :product="product.id" :media="product.media" :readonly="readonly" @change="(m) => (product = { ...product!, media: m })" />
        <UCard v-else as="section" aria-label="Images"><p>Save the product, then add images.</p></UCard>
        <VariantsCard v-model:options="form.options" v-model:rows="form.rows" :currency="currency" :readonly="readonly" :problem="problem" />
      </div>

      <fieldset class="flex min-w-0 flex-col gap-6" :disabled="readonly">
        <UCard as="section" aria-label="Publishing">
          <UFormField label="Status"><USelect v-model="form.status" :items="STATUS" :disabled="readonly" class="w-full" /></UFormField>
        </UCard>
        <UCard as="section" aria-label="Organization">
          <div class="flex flex-col gap-4">
            <UFormField label="Type"><UInput v-model="form.product_type" list="product-types" maxlength="255" class="w-full" /></UFormField>
            <UFormField label="Vendor"><UInput v-model="form.vendor" list="vendors" maxlength="255" class="w-full" /></UFormField>
            <UFormField label="Tags"><UInputTags v-model="form.tags" placeholder="Type and press Enter" add-on-blur aria-label="Tags" class="w-full" /></UFormField>
            <datalist id="product-types"><option v-for="t in facets.product_types" :key="t" :value="t" /></datalist>
            <datalist id="vendors"><option v-for="v in facets.vendors" :key="v" :value="v" /></datalist>
          </div>
        </UCard>
        <UCard as="section" aria-label="Search engines">
          <template #header><h2 class="font-semibold text-highlighted">Search engines</h2></template>
          <div class="flex flex-col gap-4">
            <UFormField label="Address" :help="product ? 'The last part of the product\'s link. Links to the old address stop working.' : 'The last part of the product\'s link. Empty: made from the title.'" :ui="{ help: 'text-default' }"><UInput v-model="form.handle" maxlength="255" class="w-full" /></UFormField>
            <UFormField label="Page title" :hint="`${form.seo_title.length} characters, about 70 are shown`" :ui="{ hint: 'text-default' }"><UInput v-model="form.seo_title" maxlength="255" :placeholder="form.title" class="w-full" /></UFormField>
            <UFormField label="Description for search results" :hint="`${form.seo_description.length} characters, about 160 are shown`" :ui="{ hint: 'text-default' }"><UTextarea v-model="form.seo_description" :rows="3" maxlength="1024" class="w-full" /></UFormField>
          </div>
        </UCard>
        <UCard v-if="product && !readonly" as="section" aria-label="Delete product">
          <UButton v-if="!deleting" color="error" variant="outline" class="text-highlighted" @click="deleting = true">Delete product</UButton>
          <div v-else class="flex flex-col gap-3">
            <p>This deletes its variants, stock and images too. Orders keep their lines. To only stop selling it, archive it.</p>
            <div class="flex gap-2">
              <UButton color="error" variant="outline" class="text-highlighted" :disabled="busy" @click="remove">Delete for good</UButton>
              <UButton color="neutral" variant="ghost" @click="deleting = false">Keep it</UButton>
            </div>
          </div>
        </UCard>
      </fieldset>
    </form>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import ProductFinder from '@/components/ProductFinder.vue';
import { useTask } from '@/lib/task';

type Item = Schemas['CollectionProduct'];
const props = defineProps<{ id: string }>();
const router = useRouter();
const { busy, error, run } = useTask();
const collection = ref<Schemas['StaffCollection']>();
const form = ref({ title: '', handle: '', description: '', published: false });
const items = ref<Item[]>([]);
const saved = ref<string[]>([]);
const done = ref('');
const deleting = ref(false);
const readonly = computed(() => !allows('admin'));
const path = computed(() => ({ path: { id: props.id } }));

const load = () =>
  run(async () => {
    const [c, p] = await Promise.all([
      body(api.GET('/admin/api/v1/collections/{id}', { params: path.value })),
      body(api.GET('/admin/api/v1/collections/{id}/products', { params: path.value })),
    ]);
    collection.value = c;
    form.value = { title: c.title, handle: c.handle, description: c.description, published: c.published };
    items.value = p;
    saved.value = p.map((x) => x.id);
  });
watch(() => props.id, load, { immediate: true });

const save = async () => {
  if (busy.value) return;
  done.value = '';
  await run(async () => {
    const ids = items.value.map((x) => x.id);
    if (ids.join() !== saved.value.join()) await api.PUT('/admin/api/v1/collections/{id}/products', { params: path.value, body: { product_ids: ids } });
    await api.PATCH('/admin/api/v1/collections/{id}', { params: path.value, body: { ...form.value, handle: form.value.handle.trim() || null } });
  });
  if (error.value) return;
  await load();
  done.value = 'Saved.';
};
const remove = () =>
  run(async () => {
    await api.DELETE('/admin/api/v1/collections/{id}', { params: path.value });
    await router.push({ name: 'collections' });
  });

const move = (at: number, by: number) => {
  const list = [...items.value];
  list.splice(at + by, 0, ...list.splice(at, 1));
  items.value = list;
};
const add = (p: Schemas['Product']) => (items.value = [...items.value, { id: p.id, handle: p.handle, title: p.title, status: p.status, thumbnail_url: p.media[0]?.thumbnail_url ?? null }]);
</script>

<template>
  <PagePanel id="collection" :title="collection?.title ?? 'Collection'" :error="error">
    <template #actions><UButton v-if="collection && !readonly" form="collection-form" type="submit" icon="i-lucide-save" :disabled="busy">Save</UButton></template>
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <div v-if="collection" class="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
      <UCard as="section" aria-label="Products">
        <template #header><h2 class="font-semibold text-highlighted">Products, in store order</h2></template>
        <p v-if="!items.length">No products yet.</p>
        <ol class="divide-y divide-default">
          <li v-for="(p, i) in items" :key="p.id" class="flex items-center gap-3 py-2">
            <img v-if="p.thumbnail_url" :src="p.thumbnail_url" alt="" class="size-10 rounded object-contain">
            <RouterLink :to="{ name: 'product', params: { id: p.id } }" class="grow text-highlighted underline">{{ p.title }}</RouterLink>
            <StatusBadge v-if="p.status !== 'active'" :status="p.status" />
            <span v-if="!readonly" class="shrink-0">
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-arrow-up" :disabled="i === 0" :aria-label="`Move ${p.title} up`" @click="move(i, -1)" />
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-arrow-down" :disabled="i === items.length - 1" :aria-label="`Move ${p.title} down`" @click="move(i, 1)" />
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-x" :aria-label="`Take ${p.title} out`" @click="items = items.filter((x) => x.id !== p.id)" />
            </span>
          </li>
        </ol>
        <template v-if="!readonly" #footer>
          <ProductFinder :added="items.map((x) => x.id)" @add="add" />
        </template>
      </UCard>

      <form id="collection-form" class="flex flex-col gap-6" @submit.prevent="save">
        <UCard as="section" aria-label="Details">
          <fieldset class="flex flex-col gap-4" :disabled="readonly">
            <UFormField label="Title" required><UInput v-model="form.title" required maxlength="255" class="w-full" /></UFormField>
            <UFormField label="Description"><UTextarea v-model="form.description" :rows="4" class="w-full" /></UFormField>
            <UFormField label="Address" help="The last part of the collection's link." :ui="{ help: 'text-default' }"><UInput v-model="form.handle" maxlength="255" class="w-full" /></UFormField>
            <USwitch v-model="form.published" label="Show in the store" :disabled="readonly" />
          </fieldset>
        </UCard>
        <UCard v-if="!readonly" as="section" aria-label="Delete collection">
          <UButton v-if="!deleting" color="error" variant="outline" class="text-highlighted" @click="deleting = true">Delete collection</UButton>
          <div v-else class="flex flex-col gap-3">
            <p>Its products stay.</p>
            <div class="flex gap-2">
              <UButton color="error" variant="outline" class="text-highlighted" :disabled="busy" @click="remove">Delete for good</UButton>
              <UButton color="neutral" variant="ghost" @click="deleting = false">Keep it</UButton>
            </div>
          </div>
        </UCard>
      </form>
    </div>
  </PagePanel>
</template>

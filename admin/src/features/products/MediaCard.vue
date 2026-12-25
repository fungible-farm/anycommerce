<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { each } from '@/lib/each';
import { useTask } from '@/lib/task';
import { upload } from './upload';

type Media = Schemas['Media'];
const props = defineProps<{ product: string; media: Media[]; readonly: boolean }>();
const emit = defineEmits<{ change: [Media[]] }>();
const { busy, error, run } = useTask();
const picker = ref<HTMLInputElement>();

async function add(files: FileList | null) {
  const list = [...(files ?? [])];
  let media = props.media;
  await run(async () => {
    // one after the other: the order picked is the order shown
    const failed = await each(list, async (f) => emit('change', (media = [...media, await upload(props.product, f)])), 1);
    if (failed.length) throw new Error(failed.map((f) => `${f.item.name}: ${f.message}`).join('. '));
  });
  if (picker.value) picker.value.value = ''; // the same file can be picked again
}
const arrange = (media: Media[]) =>
  run(async () =>
    emit('change', await body(api.PUT('/admin/api/v1/products/{id}/media', { params: { path: { id: props.product } }, body: { media: media.map(({ id, alt }) => ({ id, alt })) } }))),
  );
const move = (at: number, by: number) => {
  const m = [...props.media];
  m.splice(at + by, 0, ...m.splice(at, 1));
  return arrange(m);
};
const describe = (at: number, alt: string) => {
  if (alt !== props.media[at]!.alt) void arrange(props.media.map((m, i) => (i === at ? { ...m, alt } : m)));
};
const remove = (m: Media) =>
  run(async () => {
    await api.DELETE('/admin/api/v1/products/{id}/media/{media_id}', { params: { path: { id: props.product, media_id: m.id } } });
    emit('change', props.media.filter((x) => x.id !== m.id));
  });
</script>

<template>
  <UCard as="section" aria-label="Images">
    <template #header>
      <div class="flex items-center justify-between">
        <h2 class="font-semibold text-highlighted">Images</h2>
        <UButton v-if="!readonly" size="sm" color="neutral" variant="outline" icon="i-lucide-upload" :loading="busy" @click="picker?.click()">Add images</UButton>
      </div>
      <input ref="picker" type="file" class="hidden" multiple accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Image files" @change="add(($event.target as HTMLInputElement).files)">
    </template>
    <UAlert v-if="error" role="alert" class="mb-4" color="error" variant="subtle" :title="error" :ui="{ title: 'text-highlighted' }" />
    <p v-if="!media.length">No images yet. JPEG, PNG, WebP or GIF, up to 10 MB each.</p>
    <ol class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <li v-for="(m, i) in media" :key="m.id" class="flex flex-col gap-2 rounded-md border border-default p-2">
        <div class="relative">
          <img :src="m.thumbnail_url" :alt="m.alt" class="aspect-square w-full rounded object-contain">
          <UBadge v-if="i === 0" class="absolute top-1 left-1" color="neutral">Main image</UBadge>
        </div>
        <template v-if="!readonly">
          <UInput
            :model-value="m.alt" size="sm" maxlength="512" placeholder="What the image shows" :aria-label="`Alt text of image ${i + 1}`"
            @change="describe(i, ($event.target as HTMLInputElement).value)"
          />
          <div class="flex justify-between">
            <span>
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-arrow-left" :disabled="busy || i === 0" :aria-label="`Move image ${i + 1} earlier`" @click="move(i, -1)" />
              <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-arrow-right" :disabled="busy || i === media.length - 1" :aria-label="`Move image ${i + 1} later`" @click="move(i, 1)" />
            </span>
            <UButton size="sm" color="neutral" variant="ghost" icon="i-lucide-trash-2" :disabled="busy" :aria-label="`Delete image ${i + 1}`" @click="remove(m)" />
          </div>
        </template>
      </li>
    </ol>
  </UCard>
</template>

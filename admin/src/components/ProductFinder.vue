<script setup lang="ts">
// Find products by title or SKU and add them to a list the parent keeps.
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { useTask } from '@/lib/task';

type Product = Schemas['Product'];
defineProps<{ added: string[] }>();
const emit = defineEmits<{ add: [Product] }>();
const { busy, error, run } = useTask();
const text = ref('');
const found = ref<Product[]>();
const find = () => run(async () => void (found.value = (await body(api.GET('/admin/api/v1/products', { params: { query: { q: text.value, limit: 10 } } }))).items));
</script>

<template>
  <form class="flex gap-2" role="search" @submit.prevent="find">
    <UInput v-model="text" type="search" icon="i-lucide-search" placeholder="Title or SKU" aria-label="Find products to add" class="grow" />
    <UButton type="submit" color="neutral" variant="outline" :disabled="busy">Find</UButton>
  </form>
  <p v-if="error" role="alert" class="mt-3">{{ error }}</p>
  <p v-else-if="found && !found.length" class="mt-3">No product matches.</p>
  <ul class="mt-3 divide-y divide-default" aria-label="Found products">
    <li v-for="p in found" :key="p.id" class="flex items-center justify-between gap-3 py-2">
      <span>{{ p.title }}</span>
      <span v-if="added.includes(p.id)">Added</span>
      <UButton v-else size="sm" color="neutral" variant="outline" icon="i-lucide-plus" :aria-label="`Add ${p.title}`" @click="emit('add', p)">Add</UButton>
    </li>
  </ul>
</template>

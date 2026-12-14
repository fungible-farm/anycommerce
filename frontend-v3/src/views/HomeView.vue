<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '@/api';
import type { Collection } from '@/types';

const collections = ref<Collection[]>([]);
const error = ref<string | null>(null);
onMounted(async () => {
  try {
    collections.value = await api.categoryList();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
});
</script>

<template>
  <section>
    <h1>Collections</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <ul class="grid">
      <li v-for="c in collections" :key="c.id">
        <RouterLink :to="{ name: 'collection', params: { handle: c.handle } }" data-testid="collection-link">{{ c.title }}</RouterLink>
      </li>
    </ul>
  </section>
</template>

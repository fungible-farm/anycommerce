<script setup lang="ts">
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/api';
import type { Product } from '@/types';
import ProductCard from '@/components/Product/ProductCard.vue';

const route = useRoute();
const results = ref<Product[] | null>(null);
const error = ref<string | null>(null);

watch(
  () => route.query.q,
  async (q) => {
    const query = typeof q === 'string' ? q.trim() : '';
    results.value = null;
    error.value = null;
    if (!query) return;
    try {
      results.value = await api.publicSearch(query);
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  },
  { immediate: true },
);
</script>

<template>
  <section>
    <h1>Search</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <template v-else-if="results">
      <p v-if="results.length === 0" data-testid="search-empty">No products found</p>
      <ul class="grid">
        <li v-for="p in results" :key="p.id"><ProductCard :product="p" /></li>
      </ul>
    </template>
  </section>
</template>

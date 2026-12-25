<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { api } from '@/api';
import type { Product } from '@/types';
import ProductCard from '@/components/Product/ProductCard.vue';

const route = useRoute();
const results = ref<Product[] | null>(null);
const error = ref<string | null>(null);
const searching = ref(false);
const query = computed(() => (typeof route.query.q === 'string' ? route.query.q.trim() : ''));

watch(
  query,
  async (q) => {
    results.value = null;
    error.value = null;
    searching.value = !!q;
    if (!q) return;
    // a slower answer to an earlier search must not replace this one
    const current = () => q === query.value;
    try {
      const found = await api.publicSearch(q);
      if (current()) results.value = found;
    } catch (e) {
      if (current()) error.value = e instanceof Error ? e.message : String(e);
    } finally {
      if (current()) searching.value = false;
    }
  },
  { immediate: true },
);
</script>

<template>
  <section>
    <h1>{{ query ? `Search: ${query}` : 'Search' }}</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else-if="searching" role="status">Searching…</p>
    <p v-else-if="!results">Type what you're looking for in the search box.</p>
    <template v-else>
      <p v-if="results.length === 0" data-testid="search-empty">
        No products found. Try fewer or shorter words, or <RouterLink to="/">browse the shop</RouterLink>.
      </p>
      <p v-else class="note" role="status" data-testid="search-count">{{ results.length === 1 ? '1 product' : `${results.length} products` }}</p>
      <ul class="grid">
        <li v-for="p in results" :key="p.id"><ProductCard :product="p" /></li>
      </ul>
    </template>
  </section>
</template>

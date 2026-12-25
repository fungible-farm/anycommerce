<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '@/api';
import type { Collection, Product } from '@/types';
import ProductCard from '@/components/Product/ProductCard.vue';

/** Collections shown with products; the rest are links only. */
const SHELVES = 6;
const PER_SHELF = 4;

const tagline = import.meta.env.VITE_SHOP_TAGLINE || '';
const shopName = import.meta.env.VITE_SHOP_NAME || 'Store';
const collections = ref<Collection[]>([]);
const shelves = ref<Record<string, Product[]>>({});
const loading = ref(true);
const error = ref<string | null>(null);
const newest = computed(() => {
  const first = collections.value[0];
  return first && shelves.value[first.handle]?.find((p) => p.media?.length);
});

onMounted(async () => {
  try {
    collections.value = await api.categoryList();
    // a shelf that fails to load leaves its collection's link in place
    await Promise.allSettled(
      collections.value.slice(0, SHELVES).map(async (c) => {
        shelves.value[c.handle] = (await api.collectionGet(c.handle)).products.slice(0, PER_SHELF);
      }),
    );
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div>
    <section v-if="tagline" class="hero" data-testid="hero">
      <div>
        <h1>{{ shopName }}</h1>
        <p>{{ tagline }}</p>
        <RouterLink v-if="newest" class="button" :to="{ name: 'product', params: { handle: newest.handle } }">See {{ newest.title }}</RouterLink>
      </div>
      <RouterLink v-if="newest" :to="{ name: 'product', params: { handle: newest.handle } }" tabindex="-1" aria-hidden="true">
        <img :src="newest.media[0]!.url" alt="" />
      </RouterLink>
    </section>
    <h1 v-else>Collections</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-else-if="loading && !collections.length">Loading…</p>
    <section v-for="c in collections" :key="c.id" class="shelf">
      <h2>
        <RouterLink :to="{ name: 'collection', params: { handle: c.handle } }" data-testid="collection-link">{{ c.title }}</RouterLink>
      </h2>
      <ul class="grid">
        <li v-for="p in shelves[c.handle] ?? []" :key="p.id"><ProductCard :product="p" /></li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.hero { display: grid; grid-template-columns: 1fr 1.2fr; gap: 2rem; align-items: center; margin-bottom: 2.5rem; }
.hero h1 { font-size: clamp(2.5rem, 8vw, 4.5rem); margin-bottom: 0.5rem; }
.hero p { font-size: 1.2rem; max-width: 34ch; }
.hero img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border: var(--border); border-radius: var(--radius); box-shadow: var(--shadow); background: var(--image); }
.shelf h2 { font-size: 1.75rem; margin-top: 2.25rem; }
@media (max-width: 640px) { .hero { grid-template-columns: 1fr; gap: 1rem; } }
</style>

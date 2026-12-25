<script setup lang="ts">
import { computed } from 'vue';
import type { Product } from '@/types';
import { formatMoney } from '@/lib/core';

const props = defineProps<{ product: Product }>();
const image = computed(() => props.product.media?.[0]);
const from = computed(() => props.product.variants[0]?.price);
</script>

<template>
  <RouterLink :to="{ name: 'product', params: { handle: product.handle } }" class="product-card" data-testid="product-card">
    <img v-if="image" :src="image.thumbnail_url" :alt="image.alt || product.title" loading="lazy" data-testid="card-image" />
    <h3>{{ product.title }}</h3>
    <div v-if="from" class="price">{{ formatMoney(from) }}</div>
  </RouterLink>
</template>

<style scoped>
.product-card {
  display: block; height: 100%; padding: 0.75rem; color: inherit; text-decoration: none; background: var(--surface);
  border: var(--border); border-radius: var(--radius); box-shadow: var(--shadow);
}
.product-card:hover h3 { text-decoration: underline; }
h3 { font-size: 1.15rem; margin: 0.75rem 0 0.25rem; }
img { display: block; width: 100%; aspect-ratio: 1; object-fit: contain; background: var(--image); border-radius: calc(var(--radius) / 2); }
</style>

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
.product-card { display: block; border: 1px solid #ddd; border-radius: 8px; padding: 1rem; background: #fff; color: inherit; text-decoration: none; }
img { display: block; width: 100%; height: auto; border-radius: 4px; }
.price { color: #2e7d32; font-weight: bold; }
</style>

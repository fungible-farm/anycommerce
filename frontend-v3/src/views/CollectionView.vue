<script setup lang="ts">
import { ref, watch } from 'vue';
import { api, ApiError } from '@/api';
import type { Collection, Product } from '@/types';
import ProductCard from '@/components/Product/ProductCard.vue';
import NotFoundView from './NotFoundView.vue';

const props = defineProps<{ handle: string }>();
const collection = ref<Collection | null>(null);
const products = ref<Product[]>([]);
const notFound = ref(false);
const error = ref<string | null>(null);

watch(
  () => props.handle,
  async (handle) => {
    notFound.value = false;
    error.value = null;
    try {
      // 🤓 collection detail has no product list; products come from ?collection=
      const [c, page] = await Promise.all([api.categoryList(handle), api.productList({ collection: handle })]);
      collection.value = c;
      products.value = page.items;
    } catch (e) {
      if (e instanceof ApiError && e.isNotFound) notFound.value = true;
      else error.value = e instanceof Error ? e.message : String(e);
    }
  },
  { immediate: true },
);
</script>

<template>
  <NotFoundView v-if="notFound" what="Collection" />
  <section v-else-if="collection">
    <h1>{{ collection.title }}</h1>
    <p>{{ collection.description }}</p>
    <ul class="grid">
      <li v-for="p in products" :key="p.id"><ProductCard :product="p" /></li>
    </ul>
  </section>
  <p v-else-if="error" class="error">{{ error }}</p>
</template>

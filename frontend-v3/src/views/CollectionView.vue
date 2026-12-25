<script setup lang="ts">
import { ref, watch } from 'vue';
import { api, ApiError } from '@/api';
import type { CollectionDetail, Product } from '@/types';
import ProductCard from '@/components/Product/ProductCard.vue';
import { setTitle } from '@/lib/page';
import NotFoundView from './NotFoundView.vue';

const props = defineProps<{ handle: string }>();
const collection = ref<CollectionDetail | null>(null);
const products = ref<Product[]>([]);
const next = ref<string | null>(null);
const notFound = ref(false);
const error = ref<string | null>(null);

watch(
  () => props.handle,
  async (handle) => {
    notFound.value = false;
    error.value = null;
    try {
      // one call: the collection embeds its first page of products, in collection order
      const c = await api.collectionGet(handle);
      collection.value = c;
      setTitle(c.title);
      products.value = c.products;
      next.value = c.products_next;
    } catch (e) {
      if (e instanceof ApiError && e.isNotFound) notFound.value = true;
      else error.value = e instanceof Error ? e.message : String(e);
    }
  },
  { immediate: true },
);

async function loadMore() {
  if (!next.value) return;
  const page = await api.productList({ collection: props.handle, after: next.value });
  products.value.push(...page.items);
  next.value = page.next;
}
</script>

<template>
  <NotFoundView v-if="notFound" what="Collection" />
  <section v-else-if="collection">
    <h1>{{ collection.title }}</h1>
    <p v-if="collection.description">{{ collection.description }}</p>
    <ul class="grid">
      <li v-for="p in products" :key="p.id"><ProductCard :product="p" /></li>
    </ul>
    <button v-if="next" type="button" @click="loadMore">Load more</button>
  </section>
  <p v-else-if="error" class="error">{{ error }}</p>
</template>

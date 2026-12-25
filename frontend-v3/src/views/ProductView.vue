<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useProductStore } from '@/stores/product';
import { useCartStore } from '@/stores/cart';
import { formatMoney } from '@/lib/core';
import NotFoundView from './NotFoundView.vue';

const props = defineProps<{ handle: string }>();
const products = useProductStore();
const cart = useCartStore();
const router = useRouter();
const variantId = ref('');
const quantity = ref(1);

watch(
  () => props.handle,
  async (h) => {
    const p = await products.loadProduct(h);
    variantId.value = p?.variants[0]?.id ?? '';
    quantity.value = 1;
  },
  { immediate: true },
);

const product = computed(() => products.currentProduct);
const variant = computed(() => product.value?.variants.find((v) => v.id === variantId.value));

async function addToCart() {
  if (!variant.value) return;
  try {
    await cart.addLine(variant.value.id, quantity.value, variant.value.available);
  } catch {
    return; // cart.error is shown (quantity rules come from the wasm core)
  }
  await router.push({ name: 'cart' });
}
</script>

<template>
  <NotFoundView v-if="products.notFound" what="Product" />
  <article v-else-if="product" class="product">
    <h1>{{ product.title }}</h1>
    <img v-for="m in product.media" :key="m.id" :src="m.url" :alt="m.alt || product.title" :width="m.width" :height="m.height"
      class="media" data-testid="product-image" />
    <p class="description">{{ product.description }}</p>
    <label v-if="product.variants.length > 1">
      Variant
      <select v-model="variantId" name="variant" aria-label="Variant">
        <option v-for="v in product.variants" :key="v.id" :value="v.id">{{ v.title }}</option>
      </select>
    </label>
    <div v-if="variant" class="price" data-testid="product-price">{{ formatMoney(variant.price) }}</div>
    <p v-if="variant && variant.available !== null" data-testid="stock">
      {{ variant.available > 0 ? `${variant.available} in stock` : 'Sold out' }}
    </p>
    <label>
      Quantity
      <input v-model.number="quantity" type="number" min="1" max="1000" name="quantity" aria-label="Quantity" />
    </label>
    <button type="button" :disabled="!variant || cart.loading" @click="addToCart">Add to cart</button>
    <p v-if="cart.error" class="error" role="alert">{{ cart.error }}</p>
  </article>
  <p v-else-if="products.error" class="error">{{ products.error }}</p>
  <p v-else>Loading…</p>
</template>

<style scoped>
.media { display: block; max-width: 100%; height: auto; border: 1px solid #ddd; border-radius: 8px; background: #fff; }
.description { white-space: pre-line; }
.price { font-size: 1.5rem; font-weight: bold; color: #2e7d32; margin: 1rem 0; }
label { display: block; margin: 0.5rem 0; }
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useProductStore } from '@/stores/product';
import { useCartStore } from '@/stores/cart';
import { formatMoney } from '@/lib/core';
import { setTitle } from '@/lib/page';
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
    if (p) setTitle(p.title);
  },
  { immediate: true },
);

const product = computed(() => products.currentProduct);
/** "Size" when that is all there is to choose; variants of several options have no single name. */
const choice = computed(() => (product.value?.options.length === 1 ? product.value.options[0]!.name : 'Variant'));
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
    <div class="gallery">
      <img v-for="m in product.media" :key="m.id" :src="m.url" :alt="m.alt || product.title" :width="m.width" :height="m.height"
        class="media" data-testid="product-image" />
    </div>
    <div>
      <h1>{{ product.title }}</h1>
      <div v-if="variant" class="price" data-testid="product-price">{{ formatMoney(variant.price) }}</div>
      <p class="description">{{ product.description }}</p>
      <div class="buy">
        <div v-if="product.variants.length > 1" class="field">
          <label for="p-variant">{{ choice }}</label>
          <select id="p-variant" v-model="variantId" name="variant">
            <option v-for="v in product.variants" :key="v.id" :value="v.id">{{ v.title }}</option>
          </select>
        </div>
        <div class="field quantity">
          <label for="p-quantity">Quantity</label>
          <input id="p-quantity" v-model.number="quantity" type="number" min="1" max="1000" name="quantity" />
        </div>
      </div>
      <p v-if="variant && variant.available !== null" data-testid="stock">
        {{ variant.available > 0 ? `${variant.available} in stock` : 'Sold out' }}
      </p>
      <button type="button" class="add" :disabled="!variant || cart.loading" @click="addToCart">Add to cart</button>
      <p v-if="cart.error" class="error" role="alert">{{ cart.error }}</p>
    </div>
  </article>
  <p v-else-if="products.error" class="error">{{ products.error }}</p>
  <p v-else>Loading…</p>
</template>

<style scoped>
.product { display: grid; grid-template-columns: 1.2fr 1fr; gap: 2rem; align-items: start; }
.gallery { display: grid; gap: 1rem; }
.media { display: block; width: 100%; height: auto; border: var(--border); border-radius: var(--radius); box-shadow: var(--shadow); background: var(--image); }
.description { white-space: pre-line; }
.price { font-size: 1.75rem; }
.buy { display: flex; gap: 1rem; }
.buy .field { flex: 1; }
.buy .quantity { flex: 0 0 7rem; }
.add { width: 100%; font-size: 1.1rem; }
@media (max-width: 640px) { .product { grid-template-columns: 1fr; gap: 1.25rem; } }
</style>

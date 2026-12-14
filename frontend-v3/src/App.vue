<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useCartStore } from '@/stores/cart';

const cart = useCartStore();
const router = useRouter();
const q = ref('');

onMounted(() => cart.load());

function search() {
  router.push({ name: 'search', query: { q: q.value } });
}
</script>

<template>
  <div class="app">
    <header>
      <RouterLink to="/" class="brand">Store</RouterLink>
      <form role="search" @submit.prevent="search">
        <input v-model="q" type="search" name="q" placeholder="Search products" aria-label="Search products" />
        <button type="submit">Search</button>
      </form>
      <RouterLink to="/cart" data-testid="cart-link">Cart (<span data-testid="cart-count">{{ cart.itemCount }}</span>)</RouterLink>
    </header>
    <main class="container">
      <RouterView />
    </main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
body { font-family: system-ui, sans-serif; margin: 0; color: #222; background: #fafafa; }
header { display: flex; gap: 1rem; align-items: center; justify-content: space-between; padding: 1rem 2rem; background: #333; }
header a { color: #fff; text-decoration: none; }
.brand { font-weight: bold; font-size: 1.25rem; }
.container { max-width: 1000px; margin: 0 auto; padding: 2rem; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1rem; list-style: none; padding: 0; }
.error { color: #b00020; }
</style>

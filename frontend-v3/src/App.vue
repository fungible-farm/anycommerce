<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useCartStore } from '@/stores/cart';
import { stripeKey, useCheckoutStore } from '@/stores/checkout';
import { useAuthStore } from '@/stores/auth';

const shopName = import.meta.env.VITE_SHOP_NAME || 'Store';
/** Banner on every page, e.g. "Demo store: test payments only". */
const notice = import.meta.env.VITE_SHOP_NOTICE || '';
const cart = useCartStore();
const checkout = useCheckoutStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();
const q = ref('');

onMounted(() => {
  cart.load();
  void auth.init();
});

function search() {
  router.push({ name: 'search', query: { q: q.value } });
}
</script>

<template>
  <div class="app">
    <header>
      <RouterLink to="/" class="brand">{{ shopName }}</RouterLink>
      <form role="search" @submit.prevent="search">
        <input v-model="q" type="search" name="q" placeholder="Search products" aria-label="Search products" />
        <button type="submit">Search</button>
      </form>
      <span v-if="auth.enabled" class="account" data-testid="account">
        <template v-if="auth.signedIn">
          <RouterLink to="/account" data-testid="account-link">{{ auth.profile?.name || auth.profile?.email }}</RouterLink>
          <button type="button" data-testid="sign-out" @click="auth.signOut()">Sign out</button>
        </template>
        <button v-else type="button" data-testid="sign-in" @click="auth.signIn(route.fullPath)">Sign in</button>
      </span>
      <RouterLink to="/cart" data-testid="cart-link">Cart (<span data-testid="cart-count">{{ cart.itemCount }}</span>)</RouterLink>
    </header>
    <p v-if="checkout.pendingOrder && route.name !== 'order'" class="pending-order" data-testid="pending-order">
      Order #{{ checkout.pendingOrder.number }} is awaiting payment.
      <RouterLink :to="{ name: 'order', params: { cartId: checkout.pendingOrder.cartId } }">
        {{ stripeKey() ? 'View and pay' : 'View order' }}</RouterLink>
    </p>
    <p v-if="notice" class="notice" data-testid="notice">{{ notice }}</p>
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
.notice { margin: 0; padding: 0.5rem 2rem; background: #e3f0ff; text-align: center; }
.pending-order { margin: 0; padding: 0.5rem 2rem; background: #fff4d6; }
</style>

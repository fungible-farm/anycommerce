<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { loadFailed } from '@/lib/page';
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
// the box shows the search on screen, also after opening a shared link or going back
watch(() => route.query.q, (v) => (q.value = typeof v === 'string' ? v : ''), { immediate: true });
const reload = () => location.reload();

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
    <a href="#main" class="skip">Skip to content</a>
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
      <RouterLink to="/cart" class="cart-link" data-testid="cart-link">Cart (<span data-testid="cart-count">{{ cart.itemCount }}</span>)</RouterLink>
    </header>
    <p v-if="checkout.pendingOrder && route.name !== 'order'" class="pending-order" data-testid="pending-order">
      Order #{{ checkout.pendingOrder.number }} is awaiting payment.
      <RouterLink :to="{ name: 'order', params: { cartId: checkout.pendingOrder.cartId } }">
        {{ stripeKey() ? 'View and pay' : 'View order' }}</RouterLink>
    </p>
    <p v-if="notice" class="notice" data-testid="notice">{{ notice }}</p>
    <main id="main" class="container">
      <section v-if="loadFailed" role="alert" data-testid="load-failed">
        <h1>This page didn't load</h1>
        <p>Check your connection, then try again.</p>
        <button type="button" @click="reload">Try again</button>
      </section>
      <RouterView v-else />
    </main>
    <footer>
      <span>{{ shopName }}</span>
      <span v-if="notice">{{ notice }}</span>
    </footer>
  </div>
</template>


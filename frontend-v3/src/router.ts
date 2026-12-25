import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router';

export const routes = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/collections/:handle', name: 'collection', component: () => import('@/views/CollectionView.vue'), props: true },
  { path: '/products/:handle', name: 'product', component: () => import('@/views/ProductView.vue'), props: true },
  { path: '/search', name: 'search', component: () => import('@/views/SearchView.vue') },
  { path: '/cart', name: 'cart', component: () => import('@/views/CartView.vue') },
  { path: '/checkout', name: 'checkout', component: () => import('@/views/CheckoutView.vue') },
  { path: '/orders/:cartId', name: 'order', component: () => import('@/views/OrderView.vue'), props: true },
  { path: '/auth/callback', name: 'auth-callback', component: () => import('@/views/AuthCallbackView.vue') },
  { path: '/account', name: 'account', component: () => import('@/views/AccountView.vue') },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') },
];

// VITE_ROUTER=hash: file:// hosts (Fire TV Vega WebView loading file:///pkg/assets) have no server to
// rewrite deep links, so routes live in the fragment.
const history = import.meta.env.VITE_ROUTER === 'hash' ? createWebHashHistory() : createWebHistory();
export const router = createRouter({ history, routes });

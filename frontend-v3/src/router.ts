import { createRouter, createWebHistory } from 'vue-router';

export const routes = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/collections/:handle', name: 'collection', component: () => import('@/views/CollectionView.vue'), props: true },
  { path: '/products/:handle', name: 'product', component: () => import('@/views/ProductView.vue'), props: true },
  { path: '/search', name: 'search', meta: { title: 'Search' }, component: () => import('@/views/SearchView.vue') },
  { path: '/cart', name: 'cart', meta: { title: 'Cart' }, component: () => import('@/views/CartView.vue') },
  { path: '/checkout', name: 'checkout', meta: { title: 'Checkout' }, component: () => import('@/views/CheckoutView.vue') },
  { path: '/orders/:cartId', name: 'order', meta: { title: 'Your order' }, component: () => import('@/views/OrderView.vue'), props: true },
  { path: '/auth/callback', name: 'auth-callback', component: () => import('@/views/AuthCallbackView.vue') },
  { path: '/account', name: 'account', meta: { title: 'Account' }, component: () => import('@/views/AccountView.vue') },
  // staff only; useful where the admin API is reachable (locally, or an edge that forwards it)
  { path: '/admin', name: 'admin', meta: { title: 'Orders desk' }, component: () => import('@/views/AdminView.vue') },
  { path: '/:pathMatch(.*)*', name: 'not-found', meta: { title: 'Page not found' }, component: () => import('@/views/NotFoundView.vue') },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to, from, saved) => saved ?? (to.path === from.path ? undefined : { top: 0 }),
});

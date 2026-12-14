import { createRouter, createWebHistory } from 'vue-router';

export const routes = [
  { path: '/', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/collections/:handle', name: 'collection', component: () => import('@/views/CollectionView.vue'), props: true },
  { path: '/products/:handle', name: 'product', component: () => import('@/views/ProductView.vue'), props: true },
  { path: '/search', name: 'search', component: () => import('@/views/SearchView.vue') },
  { path: '/cart', name: 'cart', component: () => import('@/views/CartView.vue') },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') },
];

export const router = createRouter({ history: createWebHistory(), routes });

import { watch } from 'vue';
import { createRouter, createWebHistory, type RouterHistory } from 'vue-router';
import { message } from '@/api/client';
import { allows, restore, session, type Role } from '@/auth/session';

declare module 'vue-router' {
  interface RouteMeta {
    title: string;
    /** Reachable without signing in. */
    public?: boolean;
    /** Lowest role that may open the page (default: any). */
    role?: Role;
    /** Without the sidebar (printing). */
    bare?: boolean;
  }
}

export function createAdminRouter(history: RouterHistory) {
  const router = createRouter({
    history,
    routes: [
      // Entra returns to /admin?code&state (the registered address)
      { path: '/', redirect: (to) => (to.query.state ? { name: 'sign-in', query: to.query } : { name: 'home' }) },
      { path: '/sign-in', name: 'sign-in', meta: { title: 'Sign in', public: true }, component: () => import('@/auth/SignInView.vue') },
      { path: '/home', name: 'home', meta: { title: 'Home' }, component: () => import('@/features/reports/HomeView.vue') },
      { path: '/orders', name: 'orders', meta: { title: 'Orders' }, component: () => import('@/features/orders/OrdersView.vue') },
      { path: '/orders/:id', name: 'order', props: true, meta: { title: 'Order' }, component: () => import('@/features/orders/OrderView.vue') },
      { path: '/print/:paper(invoice|packing-slip)', name: 'print', props: true, meta: { title: 'Print', bare: true }, component: () => import('@/features/orders/PrintView.vue') },
      { path: '/customers', name: 'customers', meta: { title: 'Customers' }, component: () => import('@/features/customers/CustomersView.vue') },
      { path: '/customers/new', name: 'new-customer', meta: { title: 'New customer' }, component: () => import('@/features/customers/NewCustomerView.vue') },
      { path: '/customers/:id', name: 'customer', props: true, meta: { title: 'Customer' }, component: () => import('@/features/customers/CustomerView.vue') },
      { path: '/products', name: 'products', meta: { title: 'Products' }, component: () => import('@/features/products/ProductsView.vue') },
      { path: '/products/new', name: 'new-product', meta: { title: 'New product', role: 'admin' }, component: () => import('@/features/products/ProductView.vue') },
      { path: '/products/:id', name: 'product', props: true, meta: { title: 'Product' }, component: () => import('@/features/products/ProductView.vue') },
      { path: '/collections', name: 'collections', meta: { title: 'Collections' }, component: () => import('@/features/collections/CollectionsView.vue') },
      { path: '/collections/:id', name: 'collection', props: true, meta: { title: 'Collection' }, component: () => import('@/features/collections/CollectionView.vue') },
      { path: '/stock', name: 'stock', meta: { title: 'Stock' }, component: () => import('@/features/stock/StockView.vue') },
      { path: '/stock/locations', name: 'locations', meta: { title: 'Locations', role: 'admin' }, component: () => import('@/features/stock/LocationsView.vue') },
      { path: '/stock/:product', name: 'stock-item', props: true, meta: { title: 'Stock' }, component: () => import('@/features/stock/StockItemView.vue') },
      { path: '/discounts', name: 'discounts', meta: { title: 'Discounts' }, component: () => import('@/features/promotions/DiscountsView.vue') },
      { path: '/discounts/new', name: 'new-discount', meta: { title: 'New discount', role: 'admin' }, component: () => import('@/features/promotions/DiscountView.vue') },
      { path: '/discounts/:id', name: 'discount', props: true, meta: { title: 'Discount' }, component: () => import('@/features/promotions/DiscountView.vue') },
      { path: '/gift-cards', name: 'gift-cards', meta: { title: 'Gift cards' }, component: () => import('@/features/promotions/GiftCardsView.vue') },
      { path: '/gift-cards/:id', name: 'gift-card', props: true, meta: { title: 'Gift card' }, component: () => import('@/features/promotions/GiftCardView.vue') },
      { path: '/reports', name: 'reports', redirect: { name: 'sales-report' } },
      { path: '/reports/sales', name: 'sales-report', meta: { title: 'Sales report' }, component: () => import('@/features/reports/SalesView.vue') },
      { path: '/reports/products', name: 'product-report', meta: { title: 'Product report' }, component: () => import('@/features/reports/ProductSalesView.vue') },
      { path: '/reports/stock', name: 'stock-report', meta: { title: 'Stock report' }, component: () => import('@/features/reports/StockReportView.vue') },
      { path: '/reports/discounts', name: 'discount-report', meta: { title: 'Discount report' }, component: () => import('@/features/reports/DiscountReportView.vue') },
      { path: '/files', name: 'files', meta: { title: 'Import and export' }, component: () => import('@/features/files/FilesView.vue') },
      { path: '/files/:id', name: 'import', props: true, meta: { title: 'Import' }, component: () => import('@/features/files/ImportView.vue') },
      { path: '/settings', name: 'settings', meta: { title: 'Settings', role: 'admin' }, component: () => import('@/features/settings/ShopView.vue') },
      { path: '/settings/shipping', name: 'shipping', meta: { title: 'Shipping', role: 'admin' }, component: () => import('@/features/settings/ShippingView.vue') },
      { path: '/settings/taxes', name: 'taxes', meta: { title: 'Taxes', role: 'admin' }, component: () => import('@/features/settings/TaxesView.vue') },
      { path: '/settings/emails', name: 'emails', meta: { title: 'Emails', role: 'admin' }, component: () => import('@/features/settings/EmailsView.vue') },
      { path: '/settings/access', name: 'access', meta: { title: 'Access', role: 'admin' }, component: () => import('@/features/settings/AccessView.vue') },
      { path: '/audit-log', name: 'audit-log', meta: { title: 'Audit log', role: 'admin' }, component: () => import('@/features/audit/AuditLogView.vue') },
      { path: '/:rest(.*)*', name: 'not-found', meta: { title: 'Page not found' }, component: () => import('@/layout/NotFoundView.vue') },
    ],
  });

  router.beforeEach(async (to) => {
    if (to.meta.public) return true;
    const signedIn = await restore().catch((e: unknown) => {
      session.notice ??= message(e); // an ended session has said so already
      return false;
    });
    if (!signedIn) return { name: 'sign-in', query: to.path === '/home' ? {} : { next: to.fullPath } };
    if (to.meta.role && !allows(to.meta.role)) return { name: 'not-found', params: { rest: to.path.slice(1).split('/') }, replace: true };
    return true;
  });
  router.afterEach((to) => {
    document.title = `${to.meta.title} · ${session.me?.shop.name ?? 'Admin'}`;
  });
  // the session can end under an open page
  watch(
    () => session.notice,
    (n) => {
      const at = router.currentRoute.value;
      if (n && at.matched.length && !at.meta.public) void router.push({ name: 'sign-in', query: { next: at.fullPath } });
    },
  );
  return router;
}

export const router = createAdminRouter(createWebHistory(import.meta.env.BASE_URL));

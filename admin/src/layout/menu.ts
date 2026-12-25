import type { Role } from '@/auth/session';

/** Sidebar and command search, in order. A route's `meta.role` guards the page itself. */
export const menu: { label: string; icon: string; to: { name: string }; role: Role }[] = [
  { label: 'Home', icon: 'i-lucide-house', to: { name: 'home' }, role: 'staff' },
  { label: 'Orders', icon: 'i-lucide-shopping-bag', to: { name: 'orders' }, role: 'staff' },
  { label: 'Customers', icon: 'i-lucide-users', to: { name: 'customers' }, role: 'staff' },
  { label: 'Products', icon: 'i-lucide-tag', to: { name: 'products' }, role: 'staff' },
  { label: 'Collections', icon: 'i-lucide-layers', to: { name: 'collections' }, role: 'staff' },
  { label: 'Stock', icon: 'i-lucide-warehouse', to: { name: 'stock' }, role: 'staff' },
  { label: 'Discounts', icon: 'i-lucide-badge-percent', to: { name: 'discounts' }, role: 'staff' },
  { label: 'Gift cards', icon: 'i-lucide-gift', to: { name: 'gift-cards' }, role: 'staff' },
  { label: 'Reports', icon: 'i-lucide-chart-column', to: { name: 'reports' }, role: 'staff' },
  { label: 'Import and export', icon: 'i-lucide-file-spreadsheet', to: { name: 'files' }, role: 'staff' },
  { label: 'Settings', icon: 'i-lucide-settings', to: { name: 'settings' }, role: 'admin' },
  { label: 'Audit log', icon: 'i-lucide-history', to: { name: 'audit-log' }, role: 'admin' },
];

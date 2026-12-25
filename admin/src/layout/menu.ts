import type { Role } from '@/auth/session';

/** Sidebar and command search, in order. A route's `meta.role` guards the page itself. */
export const menu: { label: string; icon: string; to: { name: string }; role: Role }[] = [
  { label: 'Orders', icon: 'i-lucide-shopping-bag', to: { name: 'orders' }, role: 'staff' },
  { label: 'Audit log', icon: 'i-lucide-history', to: { name: 'audit-log' }, role: 'admin' },
];

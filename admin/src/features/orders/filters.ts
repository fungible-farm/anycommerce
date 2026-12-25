// What the order list shows. The address bar holds it, so a view can be bookmarked and shared.
import { ref } from 'vue';
import type { LocationQuery } from 'vue-router';
import type { paths } from '@/api/schema';

type Query = NonNullable<paths['/admin/api/v1/orders']['get']['parameters']['query']>;

export const KEYS = ['q', 'tag', 'status', 'fulfillment_status', 'financial_status', 'from', 'to'] as const;
export type Filters = Partial<Record<(typeof KEYS)[number], string>>;

export const PRESETS: { name: string; filters: Filters }[] = [
  { name: 'All', filters: {} },
  { name: 'To ship', filters: { status: 'open', financial_status: 'paid', fulfillment_status: 'unfulfilled' } },
  { name: 'Partly shipped', filters: { status: 'open', fulfillment_status: 'partially_fulfilled' } },
  { name: 'Unpaid', filters: { status: 'open', financial_status: 'pending' } },
  { name: 'To capture', filters: { status: 'open', financial_status: 'authorized' } },
  { name: 'Cancelled', filters: { status: 'cancelled' } },
];

/** Known, non-empty filters of an address. */
export function read(query: LocationQuery): Filters {
  const f: Filters = {};
  for (const k of KEYS) {
    const v = query[k];
    if (typeof v === 'string' && v.trim()) f[k] = v.trim();
  }
  return f;
}

export const same = (a: Filters, b: Filters) => KEYS.every((k) => (a[k] ?? '') === (b[k] ?? ''));

const day = (iso: string, plus: number): string | undefined => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y!, m! - 1, d! + plus);
  return Number.isNaN(t.getTime()) ? undefined : t.toISOString();
};

/** For the API: days become moments in the reader's time zone, `to` included. */
export const toApi = (f: Filters): Query => ({
  ...f,
  financial_status: f.financial_status as Query['financial_status'],
  from: f.from && day(f.from, 0),
  to: f.to && day(f.to, 1),
});

const STORE = 'order-filters'; // this browser only
type Saved = { name: string; filters: Filters }[];
const stored = (): Saved => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(v) ? (v as Saved) : [];
  } catch {
    return [];
  }
};
export const saved = ref<Saved>(stored());
const keep = (v: Saved) => {
  saved.value = v;
  localStorage.setItem(STORE, JSON.stringify(v));
};
export const save = (name: string, filters: Filters) => keep([...saved.value.filter((s) => s.name !== name), { name, filters: { ...filters } }]);
export const forget = (name: string) => keep(saved.value.filter((s) => s.name !== name));

// What each CSV file holds, and how an import goes on.
import { api, body, type Schemas } from '@/api/client';
import { count, words } from '@/lib/format';

export type Dataset = Schemas['Dataset'];

export const DATASETS: { value: Dataset; label: string; icon: string; about: string; /** Said before an import. */ warning?: string }[] = [
  { value: 'products', label: 'Products', icon: 'i-lucide-tag', about: 'One row per variant, with prices, SKUs and texts. Rows with the same handle are one product.' },
  {
    value: 'stock', label: 'Stock', icon: 'i-lucide-warehouse', about: 'One row per variant and location, with the count.',
    warning: 'This sets counts. What was sold since the file was exported goes back on the shelf.',
  },
  {
    value: 'customers', label: 'Customers', icon: 'i-lucide-users', about: 'Names, phone numbers, tags and marketing consent.',
    warning: 'Set accepts_marketing to yes only for people who agreed.',
  },
  {
    value: 'orders', label: 'Orders', icon: 'i-lucide-shopping-bag', about: 'Amounts and statuses. An import reads only number, tracking and carrier.',
    warning: 'A new tracking number ships everything left on the order, and the customer gets an email.',
  },
];
export const datasetOf = (d: string) => DATASETS.find((x) => x.value === d);

/** The whole file, page by page. `got` hears the number of rows so far. */
export async function exportAll(dataset: Dataset, got: (rows: number) => void = () => {}): Promise<string> {
  let csv = '';
  let after: string | undefined;
  do {
    const page = await body(api.POST('/admin/api/v1/exports/{dataset}', { params: { path: { dataset }, query: { after } } }));
    csv += page.csv;
    after = page.next ?? undefined;
    got(csv.split('\n').length - 2); // without the header and the last line end
  } while (after);
  return csv;
}

/** Share of an import that is through, 0 to 100. */
export const progress = (i: Pick<Schemas['Import'], 'units' | 'changed' | 'unchanged' | 'failed'>): number =>
  i.units ? Math.floor(((i.changed + i.unchanged + i.failed) / i.units) * 100) : 100;

const unit = (d: string) => ({ products: 'product', customers: 'customer', orders: 'order' })[d] ?? 'row';
export const units = (i: Pick<Schemas['Import'], 'dataset' | 'units'>) => count(i.units, unit(i.dataset));

/** Where an import stands, in words. */
export function outcome(i: Schemas['Import']): string {
  if (i.status === 'checked') return 'Waits for confirmation';
  if (i.status === 'running') return `${progress(i)}% done`;
  const parts = [`${i.changed} changed`, `${i.unchanged} already the same`];
  if (i.failed) parts.push(`${i.failed} failed`);
  return parts.join(', ');
}

export const where = (e: Schemas['RowError']) => (e.column ? words(e.column) : 'whole row');

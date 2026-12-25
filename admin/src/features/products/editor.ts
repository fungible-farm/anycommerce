// The product form: what the person types, and how it becomes API input. Grid rules are the server's (wasm).
import type { Schemas } from '@/api/client';
import { checkVariants, moneyToDecimal, parseMoney, problemOf, regridVariants } from '@/lib/core';

type Product = Schemas['Product'];

export interface Option {
  /** Stable while the name is being typed. */
  key: string;
  name: string;
  values: string[];
}
export interface Row {
  key: string;
  /** Missing: a new variant. */
  id?: string;
  options: string[];
  price: string;
  compareAt: string;
  sku: string;
  barcode: string;
  weight: number;
  track: boolean;
  backorder: boolean;
  /** Opening stock of a new variant. */
  stock: number;
  /** What an existing one has; `null` = not tracked. */
  available?: number | null;
}
export interface Form {
  title: string;
  handle: string;
  description: string;
  status: Schemas['ProductStatus'];
  vendor: string;
  product_type: string;
  tags: string[];
  seo_title: string;
  seo_description: string;
  options: Option[];
  rows: Row[];
}

const key = () => crypto.randomUUID();
const newRow = (options: string[], like?: Row): Row => ({
  key: key(), options, price: like?.price ?? '', compareAt: like?.compareAt ?? '', sku: '', barcode: '',
  weight: like?.weight ?? 0, track: like?.track ?? true, backorder: like?.backorder ?? false, stock: 0,
});

export const blank = (): Form => ({
  title: '', handle: '', description: '', status: 'draft', vendor: '', product_type: '', tags: [], seo_title: '', seo_description: '',
  options: [], rows: [newRow([])],
});

/** `stock` = the product's rows of the stock list: only they say whether a variant is tracked. */
export function toForm(p: Product, stock: Schemas['StockRow'][]): Form {
  const held = new Map(stock.map((s) => [s.variant_id, s]));
  return {
    title: p.title, handle: p.handle, description: p.description, status: p.status, vendor: p.vendor, product_type: p.product_type,
    tags: [...p.tags], seo_title: p.seo_title, seo_description: p.seo_description,
    options: p.options.map((o) => ({ key: key(), name: o.name, values: [...o.values] })),
    rows: p.variants.map((v) => ({
      key: v.id, id: v.id, options: [...v.options], price: moneyToDecimal(v.price), compareAt: v.compare_at_price ? moneyToDecimal(v.compare_at_price) : '',
      sku: v.sku ?? '', barcode: v.barcode ?? '', weight: v.weight_g, track: held.get(v.id)?.tracked ?? true,
      backorder: held.get(v.id)?.allow_backorder ?? false, stock: 0, available: held.get(v.id)?.tracked === false ? null : (held.get(v.id)?.available ?? 0),
    })),
  };
}

/** Options that have values: only those make variants. An option still being typed changes nothing. */
const used = (options: Option[]) => options.filter((o) => o.values.length > 0);
/** Matched by key, so renaming an option keeps its variants. */
const axes = (options: Option[]) => used(options).map((o) => ({ name: o.key, values: o.values }));

/** Rows after the options changed. A new variant starts with the price and weight of the first row. Throws `{message}`. */
export const regrid = (before: Option[], rows: Row[], after: Option[]): Row[] =>
  regridVariants(axes(before), rows.map((r) => r.options), axes(after)).map(({ options, row }) =>
    row === null ? newRow(options, rows[0]) : { ...rows[row]!, options },
  );

export interface Problem {
  /** Row the problem is in, when it is one row's. */
  row?: string;
  message: string;
}
const label = (r: Row) => r.options.join(' / ');

/** Input for `PUT /products/{id}/options` (and the same fields of a new product), or what is wrong. */
export function toGrid(f: Form, currency: string): { grid?: Schemas['Grid']; problem?: Problem } {
  const options = used(f.options).map((o) => ({ name: o.name.trim(), values: o.values }));
  const variants: Schemas['Grid']['variants'] = [];
  for (const r of f.rows) {
    try {
      const minor = (text: string) => parseMoney(text, currency).amount_minor;
      variants.push({
        id: r.id ?? null, options: r.options, sku: r.sku.trim() || null, barcode: r.barcode.trim() || null, price_minor: minor(r.price),
        compare_at_minor: r.compareAt.trim() ? minor(r.compareAt) : null, weight_g: Number(r.weight) || 0, track_inventory: r.track, allow_backorder: r.backorder,
        inventory_quantity: r.id ? 0 : Number(r.stock) || 0,
      });
    } catch (e) {
      return { problem: { row: r.key, message: `${label(r) || 'Price'}: ${problemOf(e)}` } };
    }
  }
  const message = checkVariants(options, variants.map((v) => ({ options: v.options ?? [], sku: v.sku ?? null })));
  return message ? { problem: { message } } : { grid: { options, variants } };
}

/** Everything but options and variants. */
export const toPatch = (f: Form) => ({
  title: f.title.trim(), description: f.description, status: f.status, vendor: f.vendor.trim(), product_type: f.product_type.trim(), tags: f.tags,
  seo_title: f.seo_title.trim(), seo_description: f.seo_description.trim(),
});

/** Existing variants the form no longer has. Saving deletes them with their stock. */
export const dropped = (p: Product | undefined, f: Form) => (p?.variants ?? []).filter((v) => !f.rows.some((r) => r.id === v.id));

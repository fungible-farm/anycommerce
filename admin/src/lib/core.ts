// Rules shared with the server and the storefront (wasm-api, Rust). This file only adds types.
import * as core from '@wasm/anycommerce_wasm.js';
import type { Schemas } from '@/api/client';

type Order = Schemas['Order'];

export const formatMoney = (m: Schemas['Money']): string => core.formatMoney(m);

/** Per action: why the server would refuse it on this order, or `null` when it would not. */
export const orderActions = (o: Pick<Order, 'status' | 'fulfillment_status'>): { cancel: string | null; fulfill: string | null } =>
  core.orderActions(o.status, o.fulfillment_status);

/** `12.50` in the order's currency → minor units; throws with a message for the form. */
export const parseMoney = (text: string, currency: string): Schemas['Money'] => core.parseMoney(text, currency);
/** Plain decimal for an input: 1250 USD → `12.50`. */
export const moneyToDecimal = (m: Schemas['Money']): string => core.moneyToDecimal(m);
export const countries = (): { code: string; name: string }[] => core.countries();

/** Problems per address field, or the cleaned address. Same checks as the storefront's checkout. */
export function checkAddress(a: Schemas['Address']): { address?: Schemas['Address']; problems: Record<string, string> } {
  try {
    return { address: core.validateAddress(a), problems: {} };
  } catch (e) {
    const details = (e as { details?: { field: string; message: string }[] }).details ?? [];
    return { problems: Object.fromEntries(details.map((d) => [d.field, d.message])) };
  }
}

// ---- products

export interface Axis {
  name: string;
  values: string[];
}
/** The grid after an option edit; `row` = index of the old row a variant continues. Throws `{message}`. */
export const regridVariants = (before: Axis[], rows: string[][], after: Axis[]): { options: string[]; row: number | null }[] =>
  core.regridVariants(before, rows, after);
/** Why the server would refuse these variants, or `undefined`. */
export const checkVariants = (options: Axis[], rows: { options: string[]; sku: string | null }[]): string | undefined => core.checkVariants(options, rows);

export type PriceChange = { type: 'percent'; basis_points: number } | { type: 'amount' | 'set'; minor: number };
/** Throws `{message}` when the result would be no price. */
export const changePrice = (price_minor: number, change: PriceChange): number => core.changePrice(price_minor, change);

// ---- shipping and tax

export interface Estimate {
  shipping: { rate_id: string; name: string; price_minor: number } | null;
  taxes: { name: string; rate_bps: number; amount_minor: number }[];
  total_minor: number;
}
/** Every way to deliver a basket, as checkout charges it; `shipping: null` = nothing ships there. */
export const estimateDelivery = (
  basket: { subtotal_minor: number; weight_g: number; country: string; province: string },
  zones: Schemas['Zone'][],
  rates: Schemas['Rate'][],
  taxes: Schemas['TaxRate'][],
): Estimate[] => core.estimateDelivery(basket, zones, rates, taxes);

// ---- CSV files

export interface Sheet {
  /** Rows in the file. */
  rows: number;
  /** Rows, or products, that an import would apply. */
  units: number;
  errors: Schemas['RowError'][];
  /** Columns that mean nothing for these files. */
  ignored: string[];
}
/** What the server will find in a file. Throws `{message}` when it cannot be used at all. */
export const checkSheet = (dataset: Schemas['Dataset'], csv: string, currency: string): Sheet => core.checkSheet(dataset, csv, currency);
/** Rows as a CSV file; text that a spreadsheet would run as a formula stays text. */
export const writeSheet = (rows: string[][]): string => core.writeSheet(rows);

/** Message of what the wasm core throws: a plain object, not an `Error`. */
export const problemOf = (e: unknown): string => (e as { message?: string } | null)?.message ?? String(e);

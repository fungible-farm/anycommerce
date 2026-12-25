// Shipping rates as forms show them: amounts are text in the shop's currency, weights in grams.
import type { Schemas } from '@/api/client';
import { formatMoney, moneyToDecimal, parseMoney, problemOf } from '@/lib/core';

type Rate = Schemas['Rate'];
export interface RateForm {
  name: string;
  kind: Rate['kind'];
  from: string;
  to: string;
  price: string;
  free: string;
}

export const blankRate = (): RateForm => ({ name: '', kind: 'flat', from: '', to: '', price: '', free: '' });

export function toRateForm(r: Rate, currency: string): RateForm {
  const money = (amount_minor: number) => moneyToDecimal({ amount_minor, currency });
  const bound = (n: number | null | undefined) => (n == null || r.kind === 'flat' ? '' : r.kind === 'price' ? money(n) : String(n));
  return { name: r.name, kind: r.kind, from: r.min_value ? bound(r.min_value) : '', to: bound(r.max_value), price: money(r.price_minor), free: r.free_over_minor == null ? '' : money(r.free_over_minor) };
}

/** Throws `Error` with a message for the form. */
export function toRateInput(f: RateForm, zone_id: string, currency: string): Schemas['RateInput'] {
  const money = (what: string, text: string) => {
    try {
      return parseMoney(text, currency).amount_minor;
    } catch (e) {
      throw new Error(`${what}: ${problemOf(e)}`, { cause: e });
    }
  };
  const grams = (what: string, text: string) => {
    if (!/^\d{1,9}$/.test(text.trim())) throw new Error(`${what}: enter whole grams`);
    return Number(text);
  };
  const bound = (what: string, text: string) => (f.kind === 'flat' || !text.trim() ? null : f.kind === 'price' ? money(what, text) : grams(what, text));
  return {
    zone_id,
    name: f.name.trim(),
    kind: f.kind,
    min_value: bound('From', f.from) ?? 0,
    max_value: bound('Up to', f.to),
    price_minor: money('Price', f.price),
    free_over_minor: f.free.trim() ? money('Free from', f.free) : null,
  };
}

/** `Orders from 2 kg to under 5 kg` and the like; empty for a flat rate. */
export function describeRate(r: Rate, currency: string): string {
  if (r.kind === 'flat') return '';
  const show = (n: number) => (r.kind === 'price' ? formatMoney({ amount_minor: n, currency }) : `${n} g`);
  const low = r.min_value ? `from ${show(r.min_value)}` : '';
  const high = r.max_value == null ? '' : `under ${show(r.max_value)}`;
  return low || high ? `Orders ${[low, high].filter(Boolean).join(', ')}` : '';
}

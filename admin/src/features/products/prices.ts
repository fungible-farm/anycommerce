// Bulk price change: the preview is the request. Rounding is the server crate's (wasm).
import type { Schemas } from '@/api/client';
import { changePrice, parseMoney, problemOf, type PriceChange } from '@/lib/core';

export type Kind = 'percent' | 'amount' | 'set';
export interface Line {
  product: string;
  variant: string;
  variant_id: string;
  from: Schemas['Money'];
  to: Schemas['Money'];
}

/** `-15`, `-2.50` or `20` as typed → a change. Throws `{message}`. */
export function parseChange(kind: Kind, text: string, currency: string): PriceChange {
  const t = text.trim().replace(',', '.').replace('−', '-');
  if (kind === 'percent') {
    if (!/^[+-]?\d+(\.\d{1,2})?$/.test(t)) throw new Error('Enter a percentage such as -15 or 7.5');
    return { type: 'percent', basis_points: Math.round(Number(t) * 100) };
  }
  const minus = kind === 'amount' && t.startsWith('-');
  const { amount_minor } = parseMoney(kind === 'amount' ? t.replace(/^[+-]/, '') : t, currency);
  if (amount_minor < 0) throw new Error('Enter an amount such as 2.50');
  return { type: kind, minor: minus ? -amount_minor : amount_minor };
}

/** Every price that would change, or why it cannot. */
export function preview(products: Schemas['Product'][], change: PriceChange): { lines: Line[]; problem?: string } {
  const lines: Line[] = [];
  for (const p of products)
    for (const v of p.variants) {
      try {
        const to = changePrice(v.price.amount_minor, change);
        if (to !== v.price.amount_minor)
          lines.push({ product: p.title, variant: v.title, variant_id: v.id, from: v.price, to: { ...v.price, amount_minor: to } });
      } catch (e) {
        return { lines: [], problem: `${p.title}, ${v.title}: ${problemOf(e)}` };
      }
    }
  return { lines };
}
export const toEdits = (lines: Line[]): Schemas['PriceEdit'][] =>
  lines.map((l) => ({ variant_id: l.variant_id, from_minor: l.from.amount_minor, to_minor: l.to.amount_minor }));

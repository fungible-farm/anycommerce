// A discount code as the form shows it. Amounts and percentages are text until saving.
import type { Schemas } from '@/api/client';
import { formatMoney, moneyToDecimal, parseMoney, problemOf } from '@/lib/core';
import { parsePercent, percent } from '@/lib/percent';

type Code = Schemas['DiscountCode'];
export interface DiscountForm {
  code: string;
  kind: Code['kind'];
  value: string;
  min: string;
  limit: string;
  once_per_customer: boolean;
  once_per_address: boolean;
  starts: string;
  ends: string;
  active: boolean;
}
export type State = 'active' | 'off' | 'scheduled' | 'ended' | 'used up';

/** ISO ↔ the browser's `datetime-local` field, in the viewer's own time. */
export function toField(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}
export const fromField = (local: string): string | null => (local ? new Date(local).toISOString() : null);

export const blank = (): DiscountForm => ({
  code: '', kind: 'percentage', value: '', min: '', limit: '', once_per_customer: false, once_per_address: false, starts: '', ends: '', active: true,
});

export const toForm = (d: Code, currency: string): DiscountForm => ({
  code: d.code,
  kind: d.kind,
  value: d.kind === 'percentage' ? percent(d.value) : moneyToDecimal({ amount_minor: d.value, currency }),
  min: d.min_subtotal_minor ? moneyToDecimal({ amount_minor: d.min_subtotal_minor, currency }) : '',
  limit: d.usage_limit == null ? '' : String(d.usage_limit),
  once_per_customer: d.once_per_customer,
  once_per_address: d.once_per_address,
  starts: toField(d.starts_at),
  ends: toField(d.ends_at),
  active: d.active,
});

/** Throws `Error` with a message for the form. */
export function toInput(f: DiscountForm, product_ids: string[], currency: string): Schemas['DiscountInput'] {
  const money = (what: string, text: string) => {
    try {
      return parseMoney(text, currency).amount_minor;
    } catch (e) {
      throw new Error(`${what}: ${problemOf(e)}`, { cause: e });
    }
  };
  const limit = f.limit.trim();
  if (limit && !/^[1-9]\d{0,8}$/.test(limit)) throw new Error('Uses: enter a whole number, or leave it empty for no limit');
  const value = f.kind === 'percentage' ? parsePercent(f.value) : money('Amount', f.value);
  if (value < 1) throw new Error('The discount must be more than zero');
  return {
    code: f.code.trim(),
    kind: f.kind,
    value,
    min_subtotal_minor: f.min.trim() ? money('Minimum order', f.min) : 0,
    usage_limit: limit ? Number(limit) : null,
    once_per_customer: f.once_per_customer,
    once_per_address: f.once_per_address,
    starts_at: fromField(f.starts),
    ends_at: fromField(f.ends),
    active: f.active,
    product_ids,
  };
}

/** Whether the code works now, and if not, why. */
export function stateOf(d: Pick<Code, 'active' | 'starts_at' | 'ends_at' | 'usage_limit' | 'usage_count'>, now = Date.now()): State {
  if (!d.active) return 'off';
  if (d.ends_at && Date.parse(d.ends_at) <= now) return 'ended';
  if (d.usage_limit != null && d.usage_count >= d.usage_limit) return 'used up';
  if (d.starts_at && Date.parse(d.starts_at) > now) return 'scheduled';
  return 'active';
}

export const worth = (d: Pick<Code, 'kind' | 'value'>, currency: string): string =>
  d.kind === 'percentage' ? `${percent(d.value)} % off` : `${formatMoney({ amount_minor: d.value, currency })} off`;

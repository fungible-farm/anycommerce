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

// Typed facade over the Rust/wasm domain core (wasm-api, wasm-pack --target bundler).
// Money, cart quantity rules, address/email validation, the checkout state machine and the placed-order
// "payment outstanding" rule live in Rust;
// this file only adds TypeScript types and turns thrown `{code, field, message}` objects into CoreError.
import * as core from '@wasm/anycommerce_wasm.js';
import type { Address, Money, Order } from '@/types';

export interface FieldError {
  code: string;
  field?: string;
  message: string;
}

export class CoreError extends Error {
  readonly code: string;
  readonly field?: string;
  readonly details: FieldError[];
  constructor(e: FieldError & { details?: FieldError[] }) {
    super(e.message);
    this.name = 'CoreError';
    this.code = e.code;
    this.field = e.field;
    this.details = e.details ?? [];
  }
  /** field → message, for forms (details if present, else this error's own field). */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const d of this.details.length ? this.details : [this]) if (d.field && !out[d.field]) out[d.field] = d.message;
    return out;
  }
}

function call<T>(f: () => T): T {
  try {
    return f();
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && 'message' in e) throw new CoreError(e as FieldError);
    throw e;
  }
}

export type Step = 'cart' | 'contact' | 'shipping' | 'payment' | 'done';
export type PaymentStatus = 'pending' | 'paid';

export interface CheckoutState {
  step: Step;
  email: string | null;
  shipping_address: Address | null;
  shipping_rate_id: string | null;
  shipping_selected: boolean;
  order_id: string | null;
  payment: PaymentStatus | null;
}

export type CheckoutEvent =
  | { type: 'begin'; item_count: number }
  | { type: 'submit_contact'; email: string; shipping_address: Address }
  | { type: 'select_rate'; rate_id: string | null; available: string[]; ships_free?: boolean }
  | { type: 'order_placed'; order_id: string }
  | { type: 'complete'; payment: PaymentStatus }
  | { type: 'go_to'; step: Step }
  | { type: 'cart_changed' };

export interface Named {
  code: string;
  name: string;
}

export const formatMoney = (m: Money): string => call(() => core.formatMoney(m));
export const moneyToDecimal = (m: Money): string => call(() => core.moneyToDecimal(m));
export const parseMoney = (s: string, currency: string): Money => call(() => core.parseMoney(s, currency));
export const addMoney = (a: Money, b: Money): Money => call(() => core.addMoney(a, b));
export const subtractMoney = (a: Money, b: Money): Money => call(() => core.subtractMoney(a, b));
export const multiplyMoney = (m: Money, qty: number): Money => call(() => core.multiplyMoney(m, qty));
export const currencyExponent = (code: string): number => call(() => core.currencyExponent(code));

/** Integer quantity, or throws CoreError (field "quantity"). `available` null = unlimited. */
export const validateQuantity = (
  qty: number,
  available: number | null,
  inCart = 0,
  mode: 'add' | 'update' = 'add',
): number => call(() => core.validateQuantity(qty, available, inCart, mode));

export const validateAddress = (a: Partial<Address>): Address => call(() => core.validateAddress(a));
export const validateEmail = (e: string): string => call(() => core.validateEmail(e));
export const countries = (): Named[] => core.countries();
export const regions = (country: string): Named[] => core.regions(country);
export const postalCodeRequired = (country: string): boolean => core.postalCodeRequired(country);

export const checkoutInit = (): CheckoutState => core.checkoutInit();
export const checkoutApply = (s: CheckoutState, e: CheckoutEvent): CheckoutState =>
  call(() => core.checkoutApply(s, e));
export const checkoutReachable = (s: CheckoutState): Step[] => core.checkoutReachable(s);

/** What a placed order still owes, or null when it cannot take payment (paid, refunded, voided, cancelled…).
 *  `pending` and `partially_paid` (e.g. a gift card covered part) with something left are due; `authorized`
 *  (manual capture) awaits capture, not payment. */
export const orderAmountDue = (o: Pick<Order, 'status' | 'financial_status' | 'total' | 'paid'>): Money | null =>
  call(() => core.orderAmountDue(o)) ?? null;

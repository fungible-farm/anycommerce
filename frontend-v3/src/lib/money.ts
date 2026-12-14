import type { Money } from '../types';

/** Minor-unit exponent from Intl (USD 2, JPY 0, KWD 3). */
export function currencyExponent(currency: string): number {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
}

/** Exact decimal string from integer minor units (BigInt; no float math). */
export function minorToDecimalString(m: Money): string {
  const exp = currencyExponent(m.currency);
  const n = BigInt(m.amount_minor);
  const neg = n < 0n;
  const digits = (neg ? -n : n).toString().padStart(exp + 1, '0');
  const whole = exp ? digits.slice(0, -exp) : digits;
  const frac = exp ? `.${digits.slice(-exp)}` : '';
  return `${neg ? '-' : ''}${whole}${frac}`;
}

export function formatMoney(m: Money, locale?: string): string {
  // Intl accepts decimal strings exactly (ES2023 NumberFormat v3).
  return new Intl.NumberFormat(locale, { style: 'currency', currency: m.currency }).format(
    minorToDecimalString(m) as unknown as number,
  );
}

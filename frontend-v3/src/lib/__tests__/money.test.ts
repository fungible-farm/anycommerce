import { describe, it, expect } from 'vitest';
import { formatMoney, minorToDecimalString } from '@/lib/money';

describe('money (integer minor units, no float math)', () => {
  it('minorToDecimalString uses the currency exponent', () => {
    expect(minorToDecimalString({ amount_minor: 1999, currency: 'USD' })).toBe('19.99');
    expect(minorToDecimalString({ amount_minor: 5, currency: 'USD' })).toBe('0.05');
    expect(minorToDecimalString({ amount_minor: -1050, currency: 'USD' })).toBe('-10.50');
    expect(minorToDecimalString({ amount_minor: 1500, currency: 'JPY' })).toBe('1500');
    expect(minorToDecimalString({ amount_minor: 1234, currency: 'KWD' })).toBe('1.234');
  });

  it('is exact beyond float precision', () => {
    expect(minorToDecimalString({ amount_minor: Number.MAX_SAFE_INTEGER, currency: 'USD' })).toBe(
      '90071992547409.91',
    );
  });

  it('formatMoney renders a currency string', () => {
    expect(formatMoney({ amount_minor: 4998, currency: 'USD' }, 'en-US')).toBe('$49.98');
    expect(formatMoney({ amount_minor: 0, currency: 'USD' }, 'en-US')).toBe('$0.00');
  });
});

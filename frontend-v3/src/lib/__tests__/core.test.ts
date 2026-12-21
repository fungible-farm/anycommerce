// Boundary tests: the real wasm core loaded through vite-plugin-wasm (no mocks).
import { describe, it, expect } from 'vitest';
import * as core from '@/lib/core';

const usd = (amount_minor: number) => ({ amount_minor, currency: 'USD' });

describe('wasm core: money', () => {
  it('formats integer minor units deterministically', () => {
    expect(core.formatMoney(usd(4998))).toBe('$49.98');
    expect(core.formatMoney(usd(0))).toBe('$0.00');
    expect(core.formatMoney(usd(123456789))).toBe('$1,234,567.89');
    expect(core.formatMoney({ amount_minor: 1500, currency: 'JPY' })).toBe('¥1,500');
    expect(core.moneyToDecimal({ amount_minor: 1234, currency: 'KWD' })).toBe('1.234');
  });

  it('is exact at the JS safe-integer limit', () => {
    expect(core.moneyToDecimal(usd(Number.MAX_SAFE_INTEGER))).toBe('90071992547409.91');
  });

  it('returns plain objects and throws CoreError', () => {
    const m = core.multiplyMoney(usd(2499), 2);
    expect(m).toEqual(usd(4998));
    expect(Object.getPrototypeOf(m)).toBe(Object.prototype);
    expect(core.addMoney(usd(1), usd(2))).toEqual(usd(3));
    const err = (() => {
      try {
        core.addMoney(usd(1), { amount_minor: 1, currency: 'EUR' });
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(core.CoreError);
    expect((err as core.CoreError).code).toBe('currency_mismatch');
    expect(core.parseMoney('19.99', 'USD')).toEqual(usd(1999));
  });
});

describe('wasm core: cart + address', () => {
  it('validates quantities against stock', () => {
    expect(core.validateQuantity(2, 10)).toBe(2);
    expect(() => core.validateQuantity(0, null)).toThrow(core.CoreError);
    expect(() => core.validateQuantity(3, 2)).toThrow('Only 2 available');
    expect(() => core.validateQuantity(1, 0)).toThrow('Sold out');
    expect(core.validateQuantity(0, 5, 0, 'update')).toBe(0);
  });

  it('normalizes addresses and reports field errors', () => {
    const a = core.validateAddress({
      first_name: 'Ada', last_name: 'Lovelace', line1: '1 Main St', city: 'Springfield',
      region: 'illinois', postal_code: '62701', country: 'us',
    });
    expect([a.country, a.region]).toEqual(['US', 'IL']);
    try {
      core.validateAddress({ country: 'ZZ' });
      expect.unreachable();
    } catch (e) {
      const fe = (e as core.CoreError).fieldErrors;
      expect(fe.country).toMatch(/Unknown country/);
      expect(fe.line1).toBe('Address is required');
    }
    expect(core.regions('CA').map((r) => r.code)).toContain('QC');
    expect(core.countries().length).toBeGreaterThan(240);
  });
});

describe('wasm core: checkout state machine', () => {
  it('walks cart → contact → shipping → payment → done', () => {
    let s = core.checkoutInit();
    expect(s.step).toBe('cart');
    s = core.checkoutApply(s, { type: 'begin', item_count: 1 });
    s = core.checkoutApply(s, {
      type: 'submit_contact', email: 'ada@example.com',
      shipping_address: { first_name: 'A', last_name: 'L', company: '', line1: '1 Main', line2: '', city: 'X',
        region: 'IL', postal_code: '62701', country: 'US', phone: '' },
    });
    expect(s.step).toBe('shipping');
    s = core.checkoutApply(s, { type: 'select_rate', rate_id: 'r1', available: ['r1'] });
    s = core.checkoutApply(s, { type: 'order_placed', order_id: 'o1' });
    expect(core.checkoutReachable(s)).toEqual(['payment']);
    s = core.checkoutApply(s, { type: 'complete', payment: 'pending' });
    expect(s).toMatchObject({ step: 'done', payment: 'pending', order_id: 'o1' });
  });

  it('rejects invalid transitions', () => {
    expect(() => core.checkoutApply(core.checkoutInit(), { type: 'complete', payment: 'paid' })).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
  });
});

describe('wasm core: order amount due', () => {
  const order = (status: string, financial_status: string, total: number, paid: number) => ({
    status, financial_status, total: usd(total), paid: usd(paid),
  });

  it('is the unpaid rest of an open, payable order', () => {
    expect(core.orderAmountDue(order('open', 'pending', 5000, 0))).toEqual(usd(5000));
    expect(core.orderAmountDue(order('open', 'partially_paid', 5000, 2000))).toEqual(usd(3000));
  });

  it('is null for an authorized (manual-capture) order: it awaits capture, not payment', () => {
    expect(core.orderAmountDue(order('open', 'authorized', 5000, 0))).toBeNull();
  });

  it('is null for settled, cancelled or fully paid orders', () => {
    expect(core.orderAmountDue(order('open', 'paid', 5000, 5000))).toBeNull();
    expect(core.orderAmountDue(order('open', 'refunded', 5000, 5000))).toBeNull();
    expect(core.orderAmountDue(order('cancelled', 'partially_paid', 5000, 2000))).toBeNull();
    expect(core.orderAmountDue(order('open', 'partially_paid', 5000, 5000))).toBeNull();
  });
});

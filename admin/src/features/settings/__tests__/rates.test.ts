import { expect, it } from 'vitest';
import { estimateDelivery } from '@/lib/core';
import { blankRate, describeRate, toRateForm, toRateInput } from '../rates';

const base = { id: 'r', zone_id: 'z', name: 'Post', kind: 'flat' as const, min_value: 0, max_value: null, price_minor: 1000, free_over_minor: null };

it('comes back from the form as it went in', () => {
  for (const r of [base, { ...base, free_over_minor: 0 }, { ...base, kind: 'weight' as const, min_value: 500, max_value: 2000 }, { ...base, kind: 'price' as const, min_value: 5000, free_over_minor: 9950 }]) {
    const { id: _id, ...input } = r;
    expect(toRateInput(toRateForm(r, 'AUD'), 'z', 'AUD')).toEqual(input);
  }
});

it('names what is wrong', () => {
  const f = { ...blankRate(), name: 'x', price: '10' };
  expect(() => toRateInput({ ...f, price: 'ten' }, 'z', 'AUD')).toThrow('Price');
  expect(() => toRateInput({ ...f, kind: 'weight', from: '1.5' }, 'z', 'AUD')).toThrow('From: enter whole grams');
  expect(() => toRateInput({ ...f, free: 'x' }, 'z', 'AUD')).toThrow('Free from');
  expect(toRateInput({ ...f, from: 'ignored for a flat rate' }, 'z', 'AUD').min_value).toBe(0);
});

it('says when a rate applies', () => {
  expect(describeRate(base, 'AUD')).toBe('');
  expect(describeRate({ ...base, kind: 'weight', min_value: 500, max_value: 2000 }, 'AUD')).toBe('Orders from 500 g, under 2000 g');
  expect(describeRate({ ...base, kind: 'price', max_value: 5000 }, 'AUD')).toContain('Orders under');
});

it('prices a basket with the server’s own rules', () => {
  const zones = [{ id: 'z', name: 'AU', countries: ['AU'], provinces: [] }];
  const taxes = [{ id: 't', country: 'AU', province: null, rate_bps: 1000, name: 'GST', shipping_taxable: true }];
  const basket = { subtotal_minor: 4000, weight_g: 100, country: 'AU', province: '' };
  expect(estimateDelivery(basket, zones, [base], taxes)).toEqual([
    { shipping: { rate_id: 'r', name: 'Post', price_minor: 1000 }, taxes: [{ name: 'GST', rate_bps: 1000, amount_minor: 500 }], total_minor: 5500 },
  ]);
  expect(estimateDelivery({ ...basket, country: 'NZ' }, zones, [base], taxes)).toEqual([{ shipping: null, taxes: [], total_minor: 4000 }]);
});

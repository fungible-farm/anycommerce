import { expect, it } from 'vitest';
import type { Schemas } from '@/api/client';
import { blank, fromField, stateOf, toField, toForm, toInput, worth } from '../discount';

const code = {
  id: 'd', code: 'SPRING', kind: 'percentage' as const, value: 1250, min_subtotal_minor: 5000, usage_limit: 3, usage_count: 0, once_per_customer: true,
  once_per_address: false, starts_at: '2026-03-01T09:30:00.000Z', ends_at: null, active: true, product_ids: ['p'], created_at: '', updated_at: '',
};

it('comes back from the form as it went in', () => {
  const f = toForm(code, 'AUD');
  expect(f).toMatchObject({ value: '12.5', min: '50.00', limit: '3', ends: '' });
  const { id: _id, usage_count: _n, created_at: _c, updated_at: _u, ...input } = code;
  expect(toInput(f, code.product_ids, 'AUD')).toEqual(input);
  const fixed = { ...code, kind: 'fixed' as const, value: 1000 };
  expect(toInput(toForm(fixed, 'AUD'), [], 'AUD')).toMatchObject({ kind: 'fixed', value: 1000 });
});

it('keeps the time of a date field, in the viewer’s zone', () => {
  expect(fromField(toField('2026-07-01T00:00:00.000Z'))).toBe('2026-07-01T00:00:00.000Z');
  expect([fromField(''), toField(null)]).toEqual([null, '']);
});

it('names what is wrong', () => {
  const f = { ...blank(), code: 'X', value: '10' };
  expect(toInput(f, [], 'USD')).toMatchObject({ value: 1000, usage_limit: null, min_subtotal_minor: 0 });
  expect(() => toInput({ ...f, value: '0' }, [], 'USD')).toThrow('more than zero');
  expect(() => toInput({ ...f, limit: '2.5' }, [], 'USD')).toThrow('Uses');
  expect(() => toInput({ ...f, min: 'x' }, [], 'USD')).toThrow('Minimum order');
});

it('says whether a code works now', () => {
  const now = Date.parse('2026-06-01T00:00:00Z');
  const of = (c: Partial<Schemas['DiscountCode']>) => stateOf({ ...code, ...c }, now);
  expect(of({})).toBe('active');
  expect(of({ active: false })).toBe('off');
  expect(of({ usage_count: 3 })).toBe('used up');
  expect(of({ starts_at: '2026-06-01T00:00:01Z' })).toBe('scheduled');
  expect(of({ ends_at: '2026-06-01T00:00:00Z' })).toBe('ended');
  expect(worth(code, 'USD')).toBe('12.5 % off');
  expect(worth({ kind: 'fixed', value: 1000 }, 'USD')).toContain('10.00');
});

import { beforeEach, expect, it } from 'vitest';
import { forget, PRESETS, read, same, save, saved, toApi } from '../filters';

beforeEach(() => localStorage.clear());

it('reads known, non-empty filters from the address', () => {
  expect(read({ q: ' ada ', tag: '', nonsense: 'x', status: ['a', 'b'] })).toEqual({ q: 'ada' });
  expect(same({ q: 'a' }, { q: 'a', tag: '' })).toBe(true);
  expect(same({ q: 'a' }, {})).toBe(false);
  expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length);
});

it('turns days into moments, with the last day included', () => {
  const f = toApi({ from: '2026-12-24', to: '2026-12-25' });
  expect(f.from).toBe(new Date(2026, 11, 24).toISOString());
  expect(f.to).toBe(new Date(2026, 11, 26).toISOString());
  expect(toApi({ from: 'yesterday' }).from).toBeUndefined();
});

it('keeps named views in this browser', () => {
  save('Mine', { q: 'ada' });
  save('Mine', { q: 'bob' });
  expect(saved.value).toEqual([{ name: 'Mine', filters: { q: 'bob' } }]);
  expect(JSON.parse(localStorage.getItem('order-filters')!)).toEqual(saved.value);
  forget('Mine');
  expect(saved.value).toEqual([]);
});

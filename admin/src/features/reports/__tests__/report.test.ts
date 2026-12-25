import { describe, expect, it } from 'vitest';
import { layout, PAD } from '../chart';
import { change, isPreset, PRESETS, queryOf, rangeOf } from '../report';

describe('ranges in the address bar', () => {
  it('default to 30 days and survive the round trip', () => {
    expect(rangeOf({})).toEqual({ days: 30 });
    for (const { range } of PRESETS) expect(rangeOf(queryOf(range))).toEqual(range);
    expect(rangeOf({ from: '2026-01-01', to: '2026-01-31', days: '7', by: 'week' })).toEqual({ from: '2026-01-01', to: '2026-01-31', by: 'week' });
    expect(rangeOf({ days: 'x', by: 'year' })).toEqual({ days: 30 });
  });
  it('mark the preset they are', () => {
    const on = (r: object) => PRESETS.filter((p) => isPreset(p.range, r)).map((p) => p.label);
    expect(on({ days: 30 })).toEqual(['30 days']);
    expect(on({ days: 30, by: 'week' })).toEqual([]);
    expect(on({ from: '2026-01-01' })).toEqual([]);
  });
});

it('compares with the period before', () => {
  expect(change(150, 100)).toBe('+50%');
  expect(change(50, 100)).toBe('-50%');
  expect(change(100, 100)).toBe('0%');
  expect(change(5, 0)).toBeNull();
});

describe('sales chart', () => {
  const c = layout([0, 50, 100], 372, 240);
  it('stands on zero and leaves room above the highest column', () => {
    const base = 240 - PAD.bottom;
    expect(c.ticks[0]).toEqual({ y: base, value: 0 });
    expect(c.columns[0]).toMatchObject({ y: base, path: '' });
    expect(c.columns[2]!.y).toBe(PAD.top);
    expect(c.columns[1]!.y).toBe((base + PAD.top) / 2);
  });
  it('keeps columns narrow, and dates apart', () => {
    expect(c.columns.map((x) => x.slot)).toEqual([100, 100, 100]);
    expect(c.columns[2]!.path).toMatch(/^M302,216/); // 24 wide in the middle of 264 to 364
    expect(layout(Array(30).fill(1), 372, 240).labels).toEqual([0, 10, 20]);
  });
  it('takes an empty range', () => {
    expect(layout([], 372, 240).columns).toEqual([]);
    expect(layout([0], 372, 240).ticks.length).toBeGreaterThan(1);
  });
});

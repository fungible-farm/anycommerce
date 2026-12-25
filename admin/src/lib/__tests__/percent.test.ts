import { expect, it } from 'vitest';
import { parsePercent, percent } from '@/lib/percent';

it('reads percentages exactly', () => {
  for (const [text, bps] of [['15', 1500], ['7.25', 725], [' 7,2 % ', 720], ['0', 0], ['100', 10000], ['1.15', 115]] as const) expect(parsePercent(text), text).toBe(bps);
  for (const bad of ['', 'x', '-5', '100.01', '7.255', '1e2']) expect(() => parsePercent(bad), bad).toThrow('percentage');
  expect([percent(725), percent(1500)]).toEqual(['7.25', '15']);
});

import { expect, it } from 'vitest';
import { each } from '../each';

it('runs everything, a few at a time, and returns the failures in order', async () => {
  let now = 0;
  let most = 0;
  const seen: number[] = [];
  const items = Array.from({ length: 25 }, (_, i) => i);
  const failed = await each(items, async (i) => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, i === 3 ? 9 : 1));
    now--;
    seen.push(i);
    if (i === 3 || i === 5) throw new Error(`no ${i}`);
  });
  expect(seen).toHaveLength(25);
  expect(most).toBe(4);
  expect(failed).toEqual([{ item: 3, message: 'no 3' }, { item: 5, message: 'no 5' }]);
  expect(await each([], async () => {})).toEqual([]);
});

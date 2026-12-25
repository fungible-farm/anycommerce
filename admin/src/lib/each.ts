export interface Failure<T> {
  item: T;
  message: string;
}

/** Runs `work` for every item, a few at a time. One failure does not stop the rest; all are returned, in order. */
export async function each<T>(items: readonly T[], work: (item: T) => Promise<unknown>, parallel = 4): Promise<Failure<T>[]> {
  const failed: (Failure<T> & { at: number })[] = [];
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      const item = items[at]!;
      try {
        await work(item);
      } catch (e) {
        failed.push({ at, item, message: e instanceof Error ? e.message : String(e) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, items.length) }, lane));
  return failed.sort((a, b) => a.at - b.at).map(({ item, message }) => ({ item, message }));
}

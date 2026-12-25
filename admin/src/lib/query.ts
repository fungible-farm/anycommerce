// Filters in the address bar, so a view can be bookmarked and shared.
import type { LocationQuery } from 'vue-router';

/** Known, non-empty filters of an address. */
export function pick<K extends string>(query: LocationQuery, keys: readonly K[]): Partial<Record<K, string>> {
  const f: Partial<Record<K, string>> = {};
  for (const k of keys) {
    const v = query[k];
    if (typeof v === 'string' && v.trim()) f[k] = v.trim();
  }
  return f;
}

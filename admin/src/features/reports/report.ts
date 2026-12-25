// Ranges and numbers of the reports.
import type { LocationQuery } from 'vue-router';
import { pick } from '@/lib/query';

export const PERIODS = ['day', 'week', 'month'] as const;
export type Period = (typeof PERIODS)[number];
export interface Range {
  /** The last n days, in the shop's time zone. */
  days?: number;
  from?: string;
  to?: string;
  by?: Period;
}

export const PRESETS: { label: string; range: Range }[] = [
  { label: 'Today', range: { days: 1 } },
  { label: '7 days', range: { days: 7 } },
  { label: '30 days', range: { days: 30 } },
  { label: '90 days', range: { days: 90, by: 'week' } },
  { label: '12 months', range: { days: 365, by: 'month' } },
];

/** The range in the address bar; 30 days when there is none. */
export function rangeOf(query: LocationQuery): Range {
  const q = pick(query, ['days', 'from', 'to', 'by']);
  const by = PERIODS.find((p) => p === q.by);
  const range: Range = q.from || q.to ? { from: q.from, to: q.to } : { days: Number(q.days) || 30 };
  return by ? { ...range, by } : range;
}

export const queryOf = (r: Range): Record<string, string> =>
  Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])));

export const isPreset = (preset: Range, r: Range) => preset.days === r.days && !r.from && !r.to && (preset.by ?? 'day') === (r.by ?? 'day');

/** `+12%` against the period before; `null` when there is nothing to compare with. */
export function change(now: number, before: number): string | null {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return `${p > 0 ? '+' : ''}${p}%`;
}

import type { Schemas } from '@/api/client';

export const words = (s: string) => s.replace(/_/g, ' ');
export const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });
/** A calendar day without a time zone, `2026-02-01`. */
export const day = (iso: string, style: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', ...style });
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const addressLines = (a: Schemas['Address']): string[] =>
  [`${a.first_name} ${a.last_name}`, a.company, a.line1, a.line2, `${a.city} ${a.region} ${a.postal_code}`, a.country, a.phone]
    .map((l) => (l ?? '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

// Percentages as people type them; the API counts in basis points (1500 = 15 %).

/** `7.25` or `7,25 %` → 725. Throws with a message for the form. */
export function parsePercent(text: string): number {
  const t = text.replace('%', '').trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t) || Number(t) > 100) throw new Error('Enter a percentage from 0 to 100, such as 7.25');
  return Math.round(Number(t) * 100);
}
export const percent = (bps: number): string => String(bps / 100);

// Geometry of the sales chart: one column per period, from a baseline at zero.
import { nice, ticks } from 'd3-array';

/** Room for the numbers of the axes. */
export const PAD = { left: 64, right: 8, top: 12, bottom: 24 };
const MAX_BAR = 24;
const GAP = 2;

export interface Column {
  /** Left edge and width of the slot, which is also what the pointer hits. */
  x: number;
  slot: number;
  path: string;
  /** Top of the column. */
  y: number;
}
export interface Chart {
  columns: Column[];
  ticks: { y: number; value: number }[];
  /** Indexes that carry a date below the axis. */
  labels: number[];
}

/** A column with a rounded top and a square foot. */
function column(x: number, y: number, w: number, base: number): string {
  if (base - y <= 0) return '';
  const r = Math.min(4, w / 2, base - y);
  return `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`;
}

export function layout(values: number[], width: number, height: number): Chart {
  const base = height - PAD.bottom;
  const inner = Math.max(0, width - PAD.left - PAD.right);
  const [, top] = nice(0, Math.max(1, ...values), 4);
  const y = (v: number) => base - ((base - PAD.top) * v) / top;
  const slot = values.length ? inner / values.length : 0;
  const w = Math.max(1, Math.min(MAX_BAR, slot - GAP));
  const every = Math.max(1, Math.ceil(values.length / Math.max(1, Math.floor(inner / 80))));
  return {
    columns: values.map((v, i) => {
      const x = PAD.left + i * slot;
      return { x, slot, y: y(v), path: column(x + (slot - w) / 2, y(v), w, base) };
    }),
    ticks: ticks(0, top, 4).map((value) => ({ y: y(value), value })),
    labels: values.flatMap((_, i) => (i % every === 0 ? [i] : [])),
  };
}

<script setup lang="ts">
// Net sales per period. Every number is also in the table of the sales report.
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue';
import type { Schemas } from '@/api/client';
import { formatMoney } from '@/lib/core';
import { count, day } from '@/lib/format';
import { layout, PAD } from './chart';
import type { Period } from './report';

const props = defineProps<{ rows: Schemas['SalesRow'][]; currency: string; by: Period }>();
const HEIGHT = 240;
const box = useTemplateRef('box');
const width = ref(640);
const watcher = new ResizeObserver(([e]) => (width.value = e!.contentRect.width));
onMounted(() => watcher.observe(box.value!));
onBeforeUnmount(() => watcher.disconnect());

const at = ref<number>();
const chart = computed(() => layout(props.rows.map((r) => r.net_minor), width.value, HEIGHT));
const money = (amount_minor: number) => formatMoney({ amount_minor, currency: props.currency });
const digits = new Intl.NumberFormat('en', { style: 'currency', currency: props.currency }).resolvedOptions().maximumFractionDigits ?? 2;
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
const tick = (minor: number) => {
  const v = minor / 10 ** digits;
  return v < 10_000 ? v.toLocaleString() : compact.format(v);
};
const label = (iso: string) => day(iso, props.by === 'month' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
const long = (iso: string) => (props.by === 'month' ? day(iso, { month: 'long', year: 'numeric' }) : `${props.by === 'week' ? 'Week of ' : ''}${day(iso)}`);

const point = (e: PointerEvent) => {
  const x = e.clientX - box.value!.getBoundingClientRect().left;
  const i = chart.value.columns.findIndex((c) => x >= c.x && x < c.x + c.slot);
  at.value = i < 0 ? undefined : i;
};
const step = (by: number) => (at.value = Math.min(props.rows.length - 1, Math.max(0, (at.value ?? (by > 0 ? -1 : props.rows.length)) + by)));
const tip = computed(() => {
  const [row, c] = [props.rows[at.value ?? -1], chart.value.columns[at.value ?? -1]];
  if (!row || !c) return;
  return { row, left: Math.min(Math.max(c.x + c.slot / 2, 80), width.value - 80), top: Math.max(c.y - 8, 56) };
});
const summary = computed(() => {
  const best = props.rows.reduce((a, b) => (b.net_minor > a.net_minor ? b : a), props.rows[0]!);
  return `Net sales by ${props.by}. Highest: ${long(best.start)}, ${money(best.net_minor)}. Arrow keys read the columns.`;
});
</script>

<template>
  <figure>
    <figcaption class="mb-2 text-sm">Net sales by {{ by }}, {{ currency }}</figcaption>
    <div
      ref="box" class="relative w-full rounded-md outline-primary focus-visible:outline-2" tabindex="0" role="img" :aria-label="summary" data-testid="sales-chart"
      @pointermove="point" @pointerleave="at = undefined" @blur="at = undefined" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)" @keydown.esc="at = undefined"
    >
      <svg :width="width" :height="HEIGHT" class="block text-xs">
        <g v-for="t in chart.ticks" :key="t.value">
          <line :x1="PAD.left" :x2="width - PAD.right" :y1="t.y" :y2="t.y" stroke="var(--ui-border)" />
          <text :x="PAD.left - 8" :y="t.y" dy="0.32em" text-anchor="end" fill="var(--ui-text-muted)">{{ tick(t.value) }}</text>
        </g>
        <path v-for="(c, i) in chart.columns" :key="i" :d="c.path" class="fill-indigo-600 dark:fill-indigo-500" :opacity="at === undefined || at === i ? 1 : 0.5" />
        <text v-for="i in chart.labels" :key="i" :x="chart.columns[i]!.x + chart.columns[i]!.slot / 2" :y="HEIGHT - 6" text-anchor="middle" fill="var(--ui-text-muted)">{{ label(rows[i]!.start) }}</text>
      </svg>
      <div
        v-if="tip" class="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-md border border-default bg-default px-3 py-1.5 text-sm whitespace-nowrap shadow-lg"
        :style="{ left: `${tip.left}px`, top: `${tip.top}px` }" data-testid="chart-tip"
      >
        <div class="font-semibold text-highlighted">{{ money(tip.row.net_minor) }}</div>
        <div>{{ long(tip.row.start) }}, {{ count(tip.row.orders, 'order') }}</div>
      </div>
      <span class="sr-only" aria-live="polite">{{ tip ? `${long(tip.row.start)}: ${money(tip.row.net_minor)}, ${count(tip.row.orders, 'order')}` : '' }}</span>
    </div>
  </figure>
</template>

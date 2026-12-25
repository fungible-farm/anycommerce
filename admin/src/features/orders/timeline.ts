import type { Schemas } from '@/api/client';
import { formatMoney } from '@/lib/core';
import { count, words } from '@/lib/format';

type OrderPage = Schemas['OrderPage'];
export interface Step {
  at: string;
  title: string;
  detail?: string;
  icon: string;
  /** Written by staff; the customer never sees it. */
  note?: boolean;
}

interface Data {
  tracking?: string | null;
  carrier?: string | null;
  quantity?: number;
  reason?: string;
  reference?: string;
  email?: string;
  amount_minor?: number;
  event?: { type: string; amount_minor?: number };
  outcome?: unknown;
}

const PAYMENT: Record<string, string> = {
  authorized: 'Card authorized', captured: 'Payment received', refunded: 'Refunded', failed: 'Payment failed', voided: 'Payment cancelled',
};

/** Events, notes and unfinished refunds of an order, newest first. */
export function timeline(o: OrderPage): Step[] {
  const money = (minor?: number) => (minor === undefined ? '' : formatMoney({ amount_minor: minor, currency: o.currency }));
  const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ') || undefined;
  const event = ({ kind, data, created_at: at }: Schemas['OrderEvent']): Step => {
    const d = (data ?? {}) as Data;
    switch (kind) {
      case 'placed':
        return { at, title: 'Order placed', icon: 'i-lucide-shopping-bag' };
      case 'payment': {
        const what = PAYMENT[d.event?.type ?? ''] ?? 'Payment';
        // the order did not take it: an anomaly staff should see
        const refused = d.outcome === 'rejected' ? 'not applied to this order' : d.outcome === 'ignored' ? 'no change' : undefined;
        return { at, title: join(what, money(d.event?.amount_minor))!, detail: join(d.reference, refused), icon: 'i-lucide-credit-card' };
      }
      case 'fulfilled':
        return { at, title: d.quantity ? `Shipped ${count(d.quantity, 'item')}` : 'Shipped', detail: join(d.carrier, d.tracking), icon: 'i-lucide-truck' };
      case 'cancelled':
        return { at, title: 'Cancelled', detail: d.reason || undefined, icon: 'i-lucide-ban' };
      case 'restocked':
        return { at, title: `${count(d.quantity ?? 0, 'item')} back in stock`, icon: 'i-lucide-package-check' };
      case 'email_changed':
        return { at, title: 'Email changed', icon: 'i-lucide-pencil' };
      case 'address_changed':
        return { at, title: 'Shipping address changed', icon: 'i-lucide-pencil' };
      case 'email_resent':
        return { at, title: `${d.email === 'shipped' ? 'Shipping' : 'Confirmation'} email sent again`, icon: 'i-lucide-mail' };
      default:
        return { at, title: words(kind).replace(/^./, (c) => c.toUpperCase()), detail: join(money(d.amount_minor), d.reference), icon: 'i-lucide-info' };
    }
  };
  return [
    ...o.events.map(event),
    ...o.notes.map((n): Step => ({ at: n.created_at, title: n.author, detail: n.body, icon: 'i-lucide-sticky-note', note: true })),
    ...o.refunds
      .filter((r) => r.status !== 'succeeded') // money that moved is a payment event already
      .map((r): Step => ({
        at: r.created_at,
        title: `Refund of ${formatMoney(r.amount)} ${r.status === 'failed' ? 'failed' : 'is waiting for the provider'}`,
        detail: r.error ?? undefined,
        icon: 'i-lucide-circle-alert',
      })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

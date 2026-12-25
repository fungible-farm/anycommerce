import { expect, it } from 'vitest';
import { formatMoney, orderActions } from '@/lib/core';

it('offers what the server accepts: the shared Rust rules, not a copy', () => {
  expect(orderActions({ status: 'open', fulfillment_status: 'unfulfilled' })).toEqual({ cancel: null, fulfill: null });
  expect(orderActions({ status: 'open', fulfillment_status: 'fulfilled' })).toEqual({ cancel: 'fulfilled orders cannot be cancelled', fulfill: 'already fulfilled' });
  expect(orderActions({ status: 'cancelled', fulfillment_status: 'unfulfilled' }).fulfill).toBe('only open orders can be fulfilled');
});

it('formats money', () => expect(formatMoney({ amount_minor: 2000, currency: 'AUD' })).toContain('20.00'));

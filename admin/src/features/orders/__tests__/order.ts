import type { Schemas } from '@/api/client';

export const aud = (amount_minor: number) => ({ amount_minor, currency: 'AUD' });
export const order = (over: Partial<Schemas['OrderPage']> = {}): Schemas['OrderPage'] => ({
  id: 'o1', number: 1003, email: 'a@example.com', currency: 'AUD', status: 'open', financial_status: 'paid', fulfillment_status: 'unfulfilled',
  subtotal: aud(6000), shipping: aud(0), tax: aud(0), discount: aud(0), total: aud(6000), paid: aud(6000), refunded: aud(0),
  shipping_address: null, created_at: '2026-12-25T00:00:00Z', tags: [], notes: [], fulfillments: [], events: [], refunds: [], capturable: false,
  refundable: { total: aud(6000), original: aud(5000), gift_card: aud(1000), provider: 'stripe' },
  lines: [{ id: 'l1', quantity: 3, fulfilled_quantity: 0, title: 'Pure (print)', variant_title: 'A4', sku: 'PRINT-1', unit_price: aud(2000), total: aud(6000) }],
  ...over,
});

import { words } from '@/lib/format';

/** Routes whose generic wording would be unclear. The rest read as "<verb> <resource>". */
const NAMED: Record<string, string> = {
  sign_in: 'Signed in',
  'POST /orders/{id}/fulfill': 'Marked an order shipped',
  'POST /orders/{id}/cancel': 'Cancelled an order',
  'POST /orders/{id}/fulfillments': 'Shipped items of an order',
  'POST /orders/{id}/refunds': 'Refunded an order',
  'POST /orders/{id}/capture': 'Captured a card payment',
  'POST /orders/{id}/notes': 'Added a note to an order',
  'POST /orders/{id}/emails': 'Sent an order email again',
  'PATCH /orders/{id}': 'Changed an order',
  'POST /orders/{id}/transactions': 'Recorded a payment on an order',
  'PUT /variants/{id}/inventory': 'Set stock',
  'POST /auth/logout': 'Signed out',
};
const VERB: Record<string, string> = { POST: 'Added to', PUT: 'Set', PATCH: 'Changed', DELETE: 'Deleted from' };

/** An audit entry's action in words: `PATCH /products/{id}` → "Changed products". */
export function describe(action: string): string {
  if (NAMED[action]) return NAMED[action];
  const [method = '', route = ''] = action.split(' ');
  const parts = route.split('/').filter((p) => p && !p.startsWith('{')).map((p) => words(p).replace(/-/g, ' '));
  return `${VERB[method] ?? method} ${parts.join(', ')}`.trim();
}

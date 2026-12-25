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
  'POST /customers': 'Added a customer',
  'PATCH /customers/{id}': 'Changed a customer',
  'DELETE /customers/{id}': 'Erased a customer',
  'POST /customers/{id}/addresses': 'Added an address to a customer',
  'PUT /customers/{id}/addresses/{address_id}': 'Changed an address of a customer',
  'DELETE /customers/{id}/addresses/{address_id}': 'Deleted an address of a customer',
  'POST /customers/{id}/notes': 'Added a note to a customer',
  'POST /exports/{dataset}': 'Exported a CSV file',
  'POST /imports': 'Uploaded a CSV file',
  'POST /imports/{id}/run': 'Imported a CSV file',
  'PATCH /shop': 'Changed the shop details',
  'POST /api-keys': 'Created an API key',
  'DELETE /api-keys/{id}': 'Revoked an API key',
  'DELETE /staff/{id}/sessions': 'Signed someone out everywhere',
  'PUT /email-templates/{name}': 'Reworded an email',
  'DELETE /email-templates/{name}': 'Went back to the built-in email',
  'POST /gift_cards': 'Issued a gift card',
  'POST /gift_cards/{id}/adjustments': 'Changed the balance of a gift card',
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

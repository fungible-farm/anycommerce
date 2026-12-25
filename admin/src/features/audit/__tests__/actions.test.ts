import { expect, it } from 'vitest';
import { describe as words } from '../actions';

it.each([
  ['sign_in', 'Signed in'],
  ['POST /orders/{id}/fulfill', 'Marked an order shipped'],
  ['PATCH /products/{id}', 'Changed products'],
  ['DELETE /discount_codes/{id}', 'Deleted from discount codes'],
  ['POST /products/{id}/media', 'Added to products, media'],
  ['POST /api-keys', 'Created an API key'],
])('%s reads as "%s"', (action, text) => expect(words(action)).toBe(text));

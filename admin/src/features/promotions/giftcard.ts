import type { Schemas } from '@/api/client';

/** Whether a customer can pay with it now, and if not, why. */
export function cardState(g: Pick<Schemas['GiftCard'], 'active' | 'expires_at' | 'balance'>, now = Date.now()): 'active' | 'off' | 'expired' | 'used up' {
  if (!g.active) return 'off';
  if (g.expires_at && Date.parse(g.expires_at) <= now) return 'expired';
  return g.balance.amount_minor > 0 ? 'active' : 'used up';
}

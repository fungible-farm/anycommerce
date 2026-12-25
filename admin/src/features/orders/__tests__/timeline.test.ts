import { expect, it } from 'vitest';
import { timeline } from '../timeline';
import { aud, order } from './order';

it('tells the story newest first, notes and unfinished refunds included', () => {
  const at = (d: number) => `2026-12-0${d}T00:00:00Z`;
  const o = order({
    events: [
      { kind: 'placed', data: {}, created_at: at(1) },
      { kind: 'payment', data: { event: { type: 'captured', amount_minor: 6000 }, reference: 'pi_1', outcome: { applied: {} } }, created_at: at(2) },
      { kind: 'payment', data: { event: { type: 'captured', amount_minor: 1 }, reference: 'pi_2', outcome: 'rejected' }, created_at: at(3) },
      { kind: 'fulfilled', data: { tracking: 'AP1', carrier: 'AusPost', quantity: 1 }, created_at: at(4) },
      { kind: 'fulfilled', data: { tracking: null }, created_at: at(5) }, // before shipments were recorded
      { kind: 'refund_required', data: { amount_minor: 100, reference: 'pi_2' }, created_at: at(6) },
    ],
    notes: [{ id: 'n', author: 'alice', body: 'Call first', created_at: at(7) }],
    refunds: [
      { id: 'r1', method: 'original', amount: aud(500), reason: '', status: 'failed', error: 'disputed', actor: 'a', restocked: [], created_at: at(8) },
      { id: 'r2', method: 'original', amount: aud(500), reason: '', status: 'succeeded', actor: 'a', restocked: [], created_at: at(9) },
    ],
  });
  expect(timeline(o).map((s) => [s.title, s.detail, s.note])).toEqual([
    [expect.stringMatching(/^Refund of .*5\.00 failed$/), 'disputed', undefined],
    ['alice', 'Call first', true],
    ['Refund required', expect.stringMatching(/1\.00 · pi_2$/), undefined],
    ['Shipped', undefined, undefined],
    ['Shipped 1 item', 'AusPost · AP1', undefined],
    [expect.stringMatching(/^Payment received · .*0\.01$/), 'pi_2 · not applied to this order', undefined],
    [expect.stringMatching(/^Payment received · .*60\.00$/), 'pi_1', undefined],
    ['Order placed', undefined, undefined],
  ]);
});

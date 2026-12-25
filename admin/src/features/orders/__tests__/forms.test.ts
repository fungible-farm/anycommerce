import { afterEach, expect, it } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import type { Schemas } from '@/api/client';
import RefundForm from '../RefundForm.vue';
import ShipForm from '../ShipForm.vue';
import { aud, order } from './order';

enableAutoUnmount(afterEach);
const shipped = order({ fulfillment_status: 'fulfilled', lines: [{ ...order().lines[0]!, fulfilled_quantity: 3 }] });

it('sends one refund id for the same form, and a new one after a change', async () => {
  const w = mount(RefundForm, { props: { order: shipped, busy: false }, global: { plugins: [ui] } });
  const sent = () => (w.emitted('refund') ?? []).map(([b]) => b as Schemas['NewRefund']);
  const [amount] = w.findAll('input[inputmode="decimal"]');
  await amount!.setValue('12.50');
  await w.get('input[type="number"]').setValue('1');
  await w.trigger('submit');
  await w.trigger('submit');
  expect(sent()[0]).toMatchObject({ method: 'original', amount_minor: 1250, reason: '', restock: [{ line_id: 'l1', quantity: 1 }] });
  expect(sent()[1]!.id).toBe(sent()[0]!.id);
  await amount!.setValue('12.51');
  await w.trigger('submit');
  expect(sent()[2]!.id).not.toBe(sent()[0]!.id);
});

it.each([['50.01', 'At most'], ['0', 'above zero'], ['abc', '']])('refuses a refund of %s', async (text, says) => {
  const w = mount(RefundForm, { props: { order: shipped, busy: false }, global: { plugins: [ui] } });
  await w.get('input[inputmode="decimal"]').setValue(text);
  await w.trigger('submit');
  expect(w.emitted('refund')).toBeUndefined();
  expect(w.text()).toContain(says);
});

it('offers back to stock only what shipped and has not come back', () => {
  const back = { id: 'r', method: 'manual', amount: aud(1), reason: '', actor: 'a', created_at: '', restocked: [{ line_id: 'l1', quantity: 2 }] } as const;
  const make = (status: 'succeeded' | 'failed') =>
    mount(RefundForm, { props: { order: { ...shipped, refunds: [{ ...back, restocked: [...back.restocked], status }] }, busy: false }, global: { plugins: [ui] } });
  expect(make('succeeded').get('input[type="number"]').attributes('max')).toBe('1');
  expect(make('failed').get('input[type="number"]').attributes('max')).toBe('3');
  expect(mount(RefundForm, { props: { order: order(), busy: false }, global: { plugins: [ui] } }).find('input[type="number"]').exists()).toBe(false);
});

it('ships what is left unless told otherwise', async () => {
  const w = mount(ShipForm, { props: { order: order({ lines: [{ ...order().lines[0]!, fulfilled_quantity: 1 }] }), busy: false }, global: { plugins: [ui] } });
  await w.trigger('submit');
  await w.get('input[type="number"]').setValue('1');
  await w.trigger('submit');
  const [all, one] = w.emitted('ship')!.map(([b]) => b as Schemas['Shipment']);
  expect(all).toMatchObject({ tracking: null, carrier: null, lines: [{ line_id: 'l1', quantity: 2 }] });
  expect(one!.lines).toEqual([{ line_id: 'l1', quantity: 1 }]);
  expect(one!.id).not.toBe(all!.id);
});

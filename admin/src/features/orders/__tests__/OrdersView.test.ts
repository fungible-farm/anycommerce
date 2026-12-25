import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { createMemoryHistory, createRouter } from 'vue-router';
import OrdersView from '../OrdersView.vue';

const aud = (amount_minor: number) => ({ amount_minor, currency: 'AUD' });
const order = (over: object = {}) => ({
  id: 'o1', number: 1003, email: 'a@example.com', total: aud(2000), status: 'open', financial_status: 'paid',
  fulfillment_status: 'unfulfilled', shipping_address: null, created_at: '2026-12-25T00:00:00Z',
  lines: [{ id: 'l1', quantity: 1, title: 'Pure (print)', variant_title: 'A4', sku: 'PRINT-1' }], ...over,
});
const answers: [number, unknown][] = [];
const calls: Request[] = [];

enableAutoUnmount(afterEach);
beforeEach(() => {
  answers.length = calls.length = 0;
  sessionStorage.setItem('staff-token', 'T');
  vi.stubGlobal('fetch', async (r: Request) => {
    calls.push(r);
    const [status, body] = answers.shift()!;
    return new Response(JSON.stringify(body), { status });
  });
});

const view = async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: OrdersView }] });
  const w = mount(OrdersView, { global: { plugins: [router, ui], stubs: { PagePanel: { props: ['error'], template: '<div><p role="alert">{{ error }}</p><slot /></div>' } } } });
  await flushPromises();
  return w;
};

it('lists orders and sends the trimmed tracking number', async () => {
  answers.push([200, [order()]], [200, order({ fulfillment_status: 'fulfilled' })]);
  const w = await view();
  expect(calls[0]!.url).toMatch(/\/admin\/api\/v1\/orders\?limit=25$/);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer T');
  expect(w.get('[data-testid="admin-order"]').text()).toContain('1 × Pure (print) (A4)');

  await w.get('input').setValue(' AP123 ');
  await w.get('[data-testid="ship"]').trigger('submit');
  await flushPromises();
  expect(await calls[1]!.json()).toEqual({ tracking: 'AP123' });
  expect(w.find('[data-testid="ship"]').exists()).toBe(false);
});

it('says when an order is unpaid, and offers no shipping for a cancelled one', async () => {
  answers.push([200, [order({ financial_status: 'pending' }), order({ id: 'o2', status: 'cancelled' })]]);
  const w = await view();
  expect(w.findAll('[data-testid="ship"]').map((f) => f.get('button').text())).toEqual(['Mark shipped, unpaid']);
});

it('pages by the last order and shows what the server refused', async () => {
  answers.push([200, Array.from({ length: 25 }, (_, i) => order({ id: `o${i}` }))], [409, { error: { code: 'conflict', message: 'only open orders can be fulfilled' } }]);
  const w = await view();
  await w.findAll('button')[25]!.trigger('click');
  await flushPromises();
  expect(calls[1]!.url).toMatch(/before=o24$/);
  expect(w.get('[role="alert"]').text()).toBe('only open orders can be fulfilled');
});

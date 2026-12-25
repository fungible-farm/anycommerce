import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { createMemoryHistory, createRouter } from 'vue-router';
import OrdersView from '../OrdersView.vue';
import { order } from './order';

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

const view = async (at = '/') => {
  const other = { template: '<div />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: OrdersView }, { path: '/orders/:id', name: 'order', component: other }, { path: '/print/:paper', name: 'print', component: other }],
  });
  await router.push(at);
  const w = mount(OrdersView, { global: { plugins: [router, ui], stubs: { PagePanel: { props: ['error'], template: '<div><p role="alert">{{ error }}</p><slot /></div>' } } } });
  await flushPromises();
  return w;
};
const button = (w: Awaited<ReturnType<typeof view>>, text: string) => w.findAll('button').find((b) => b.text() === text)!;

it('asks for what the address says, and pages by the last order', async () => {
  answers.push([200, Array.from({ length: 50 }, (_, i) => order({ id: `o${i}` }))], [200, []]);
  const w = await view('/?q=ada&financial_status=paid');
  const asked = new URL(calls[0]!.url).searchParams;
  expect([asked.get('limit'), asked.get('q'), asked.get('financial_status'), asked.has('tag')]).toEqual(['50', 'ada', 'paid', false]);
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer T');
  await button(w, 'Older orders').trigger('click');
  await flushPromises();
  expect(new URL(calls[1]!.url).searchParams.get('before')).toBe('o49');
});

it('names each order that could not ship, keeps it selected, and reuses its shipment id', async () => {
  answers.push([200, [order(), order({ id: 'o2', number: 1002 })]], [200, order({ fulfillment_status: 'fulfilled' })], [409, { error: { code: 'conflict', message: 'conflict: only open orders can be fulfilled' } }]);
  const w = await view();
  await w.get('[aria-label="Select all"]').trigger('click');
  expect(w.get('[role="group"]').text()).toContain('2 orders selected');
  await button(w, 'Ship').trigger('click');
  await flushPromises();
  expect(w.get('[role="status"]').text()).toContain('1 order shipped, 1 failed');
  expect(w.get('[role="status"] li').text()).toBe('#1002: conflict: only open orders can be fulfilled');
  expect(w.get('[role="group"]').text()).toContain('1 order selected');
  answers.push([200, order({ id: 'o2', number: 1002, fulfillment_status: 'fulfilled' })]);
  await button(w, 'Ship').trigger('click');
  await flushPromises();
  const ids = await Promise.all(calls.slice(1).map(async (c) => ((await c.json()) as { id: string }).id));
  expect(ids[2]).toBe(ids[1]);
  expect(ids[1]).not.toBe(ids[0]);
});

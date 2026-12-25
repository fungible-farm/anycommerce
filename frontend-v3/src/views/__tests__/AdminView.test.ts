import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
const route = vi.hoisted(() => ({ query: {} as Record<string, string> }));
const replace = vi.hoisted(() => vi.fn());
vi.mock('vue-router', async (orig) => ({ ...(await orig<typeof import('vue-router')>()), useRoute: () => route, useRouter: () => ({ replace }) }));
const sso = vi.hoisted(() => ({ on: null as null | { start: () => Promise<void>; finish: () => Promise<string> } }));
vi.mock('@/auth/staff', async (orig) => ({ ...(await orig<typeof import('@/auth/staff')>()), staffSso: () => sso.on }));

import AdminView from '@/views/AdminView.vue';

const aud = (amount_minor: number) => ({ amount_minor, currency: 'AUD' });
const order = (over: object = {}) => ({
  id: 'o1', number: 1003, email: 'a@example.com', total: aud(2000), status: 'open', financial_status: 'paid',
  fulfillment_status: 'unfulfilled', shipping_address: null, created_at: '2026-12-25T00:00:00Z',
  lines: [{ id: 'l1', quantity: 1, title: 'Pure (print)', variant_title: 'A4', sku: 'PRINT-1' }], ...over,
});
const answers: [number, unknown][] = [];
const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => {
  const [status, body] = answers.shift()!;
  return new Response(body === null ? null : JSON.stringify(body), { status });
});
const call = (n: number) => {
  const [url, init] = fetchMock.mock.calls[n]!;
  return { url, method: init.method, auth: (init.headers as Record<string, string>).Authorization, body: init.body };
};

enableAutoUnmount(afterEach);
beforeEach(() => {
  sessionStorage.clear();
  vi.unstubAllEnvs();
  route.query = {};
  replace.mockClear();
  sso.on = null;
  answers.length = 0;
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

const signIn = async () => {
  const w = mount(AdminView);
  await w.get('#a-shop').setValue('lma0');
  await w.get('#a-email').setValue('owner@example.com');
  await w.get('#a-password').setValue('pw');
  await w.get('form').trigger('submit');
  await flushPromises();
  return w;
};

describe('orders desk', () => {
  it('signs in, lists orders and marks one shipped with its tracking number', async () => {
    answers.push([200, { token: 'T' }], [200, [order()]], [200, order({ fulfillment_status: 'fulfilled' })]);
    const w = await signIn();
    expect(call(0)).toMatchObject({ url: '/admin/api/v1/auth/login', auth: undefined });
    expect(call(1)).toMatchObject({ url: '/admin/api/v1/orders?limit=25', auth: 'Bearer T' });
    expect(w.get('[data-testid="admin-order"]').text()).toContain('1 × Pure (print) (A4)');

    await w.get('#t-o1').setValue(' AP123 ');
    await w.get('.ship').trigger('submit');
    await flushPromises();
    expect(call(2)).toMatchObject({ url: '/admin/api/v1/orders/o1/fulfill', method: 'POST', body: '{"tracking":"AP123"}' });
    expect(w.get('[data-testid="admin-status"]').text()).toContain('fulfilled');
    expect(w.find('.ship').exists()).toBe(false);
  });

  it('says when an order is unpaid, and offers no shipping for a cancelled one', async () => {
    answers.push([200, { token: 'T' }], [200, [order({ financial_status: 'pending' }), order({ id: 'o2', status: 'cancelled' })]]);
    const w = await signIn();
    expect(w.findAll('.ship').map((f) => f.get('button').text())).toEqual(['Mark shipped, unpaid']);
  });

  it('stays signed out after a wrong password, and signs out when the session has ended', async () => {
    answers.push([401, { error: { code: 'unauthorized', message: 'unauthorized' } }]);
    const w = await signIn();
    expect(w.get('[role="alert"]').text()).toContain('Wrong');
    w.unmount();

    sessionStorage.setItem('staff-token', 'old');
    answers.push([401, null]);
    const again = mount(AdminView);
    await flushPromises();
    expect(again.get('[role="alert"]').text()).toContain('session ended');
    expect(again.find('#a-password').exists()).toBe(true);
    expect(sessionStorage.getItem('staff-token')).toBeNull();
  });
});

describe('orders desk with Microsoft sign-in', () => {
  const back = async (finish: () => Promise<string>) => {
    vi.stubEnv('VITE_SHOP_HANDLE', 'lma0');
    sso.on = { start: vi.fn(async () => {}), finish };
    route.query = { code: 'c', state: 's' };
    const w = mount(AdminView);
    await flushPromises();
    return w;
  };

  it('offers Microsoft instead of a password', async () => {
    vi.stubEnv('VITE_SHOP_HANDLE', 'lma0');
    sso.on = { start: vi.fn(async () => {}), finish: vi.fn() };
    const w = mount(AdminView);
    expect(w.find('#a-password').exists()).toBe(false);
    await w.get('[data-testid="admin-sso"]').trigger('click');
    expect(sso.on.start).toHaveBeenCalledOnce();
  });

  it('exchanges the Entra token on the way back and clears the address', async () => {
    answers.push([200, { token: 'T' }], [200, [order()]]);
    const w = await back(async () => 'entra-token');
    expect(call(0)).toMatchObject({ url: '/admin/api/v1/auth/entra', body: '{"shop":"lma0","access_token":"entra-token"}' });
    expect(call(1).auth).toBe('Bearer T');
    expect(replace).toHaveBeenCalledWith({ name: 'admin' });
    expect(w.findAll('[data-testid="admin-order"]')).toHaveLength(1);
  });

  it.each([
    [403, 'no role'],
    [401, 'did not accept'],
  ])('says why the shop refused (%i)', async (status, message) => {
    answers.push([status, null]);
    const w = await back(async () => 'entra-token');
    expect(w.get('[role="alert"]').text()).toContain(message);
    expect(w.find('[data-testid="admin-sso"]').exists()).toBe(true);
  });

  it('shows what Microsoft said when it refused', async () => {
    const w = await back(async () => Promise.reject(new Error('access_denied')));
    expect(w.get('[role="alert"]').text()).toContain('access_denied');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

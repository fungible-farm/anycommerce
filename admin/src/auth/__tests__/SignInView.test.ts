import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import ui from '@nuxt/ui/vue-plugin';
import { createMemoryHistory } from 'vue-router';
const sso = vi.hoisted(() => ({ on: null as null | { start: () => Promise<void>; finish: () => Promise<string> } }));
vi.mock('@/auth/staff', () => ({ staffSso: () => sso.on }));
import '@/lib/core'; // loads its wasm before fetch is stubbed
import { createAdminRouter } from '@/router';
import { session } from '@/auth/session';
import SignInView from '../SignInView.vue';

const fetchMock = vi.fn();
enableAutoUnmount(afterEach);
beforeEach(() => {
  sessionStorage.clear();
  Object.assign(session, { me: null, notice: null });
  vi.stubEnv('VITE_SHOP_HANDLE', 'lma0');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

const at = async (url: string) => {
  const router = createAdminRouter(createMemoryHistory());
  await router.push(url);
  const w = mount(SignInView, { global: { plugins: [router, ui] } });
  await flushPromises();
  return { w, router };
};

describe('back from Microsoft', () => {
  it.each([
    [403, 'no role'],
    [401, 'did not accept'],
  ])('says why the shop refused (%i) and clears the spent code', async (status, text) => {
    sso.on = { start: vi.fn(), finish: async () => 'entra-token' };
    fetchMock.mockResolvedValue(new Response('{}', { status }));
    const { w, router } = await at('/?code=c&state=s');
    expect(await (fetchMock.mock.calls[0]![0] as Request).json()).toEqual({ shop: 'lma0', access_token: 'entra-token' });
    expect(w.get('[role="alert"]').text()).toContain(text);
    expect(router.currentRoute.value.fullPath).toBe('/sign-in');
  });

  it('shows what Microsoft said when it refused', async () => {
    sso.on = { start: vi.fn(), finish: () => Promise.reject(new Error('access_denied')) };
    const { w } = await at('/?error=access_denied&state=s');
    expect(w.get('[role="alert"]').text()).toContain('access_denied');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('never sends a signed-in person to another site', async () => {
  sso.on = null;
  fetchMock.mockImplementation(async (r: Request) =>
    new Response(JSON.stringify(r.url.endsWith('/me') ? { id: 'x', name: 'o', role: 'owner', via_api_key: false, shop: { name: 'S' } } : r.url.endsWith('/login') ? { token: 'T' } : [])));
  const { w, router } = await at('/sign-in?next=//evil.example/x');
  for (const [i, v] of ['lma0', 'o@x.test', 'pw'].entries()) await w.findAll('input')[i]!.setValue(v);
  await w.get('form').trigger('submit');
  await flushPromises();
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/orders'));
});

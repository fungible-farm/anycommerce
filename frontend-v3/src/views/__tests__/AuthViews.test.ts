import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const api = vi.hoisted(() => ({ me: vi.fn() }));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));
const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock('vue-router', () => ({ useRouter: () => router }));

import AuthCallbackView from '@/views/AuthCallbackView.vue';
import AccountView from '@/views/AccountView.vue';
import { ApiError } from '@/api';
import { getAccessToken } from '@/auth';
import { setManager, type Manager } from '@/stores/auth';

const user = (state?: unknown) => ({
  access_token: 'zitadel-jwt', expired: false, state,
  profile: { email: 'a@b.co', name: 'Ann' },
});
const fake = (u: ReturnType<typeof user> | null = null) => ({
  getUser: vi.fn().mockResolvedValue(u),
  signinRedirect: vi.fn(),
  signinRedirectCallback: vi.fn(),
  signoutRedirect: vi.fn(),
  removeUser: vi.fn(),
  events: { addUserLoaded: vi.fn(), addUserUnloaded: vi.fn(), addAccessTokenExpired: vi.fn() },
});
const use = (m: ReturnType<typeof fake> | null) => setManager(m as unknown as Manager | null);

describe('AuthCallbackView', () => {
  beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks(); });

  it('completes the PKCE exchange and returns to the same-site path', async () => {
    const m = fake();
    m.signinRedirectCallback.mockResolvedValue(user({ returnTo: '/cart' }));
    use(m);
    mount(AuthCallbackView);
    await flushPromises();
    expect(router.replace).toHaveBeenCalledWith('/cart');
  });

  it('shows the IdP error instead of redirecting', async () => {
    const m = fake();
    m.signinRedirectCallback.mockRejectedValue(new Error('invalid_grant'));
    use(m);
    const w = mount(AuthCallbackView);
    await flushPromises();
    expect(router.replace).not.toHaveBeenCalled();
    expect(w.get('[data-testid="auth-error"]').text()).toContain('invalid_grant');
  });
});

describe('AccountView', () => {
  beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks(); });

  it('SSO off → no sign-in offered, no API call', async () => {
    use(null);
    const w = mount(AccountView);
    await flushPromises();
    expect(w.text()).toContain('not available');
    expect(api.me).not.toHaveBeenCalled();
  });

  it('signed out → sign-in button redirects back to /account', async () => {
    const m = fake();
    use(m);
    const w = mount(AccountView);
    await flushPromises();
    await w.get('[data-testid="account-sign-in"]').trigger('click');
    expect(m.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/account' } });
  });

  it('signed in → bearer set, profile from /customers/me', async () => {
    use(fake(user()));
    api.me.mockResolvedValue({ id: 'c1', email: 'a@b.co', first_name: 'Ann', last_name: 'Lee' });
    const w = mount(AccountView);
    await flushPromises();
    expect(getAccessToken()).toBe('zitadel-jwt');
    expect(w.get('[data-testid="account-profile"]').text()).toContain('Ann Lee');
  });

  it('422 → asks the shopper to verify their email', async () => {
    use(fake(user()));
    api.me.mockRejectedValue(new ApiError(422, 'unprocessable', 'unverified'));
    const w = mount(AccountView);
    await flushPromises();
    expect(w.get('[data-testid="account-error"]').text()).toContain('verify your email');
  });
});

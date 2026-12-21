import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import type { User } from 'oidc-client-ts';
import { authConfig, scopes, createUserManager, getAccessToken, setAccessToken, CALLBACK_PATH } from '@/auth';
import { useAuthStore, setManager, type Manager } from '@/stores/auth';
import { ApiClient } from '@/api';

describe('authConfig', () => {
  it('is off unless issuer and client id are set', () => {
    expect(authConfig({}, 'https://shop.app4.dog')).toBeNull();
    expect(authConfig({ VITE_OIDC_ISSUER: 'https://auth.app4.dog' }, 'x')).toBeNull();
    expect(authConfig({ VITE_OIDC_CLIENT_ID: 'c' }, 'x')).toBeNull();
    expect(authConfig({ VITE_OIDC_ISSUER: ' ', VITE_OIDC_CLIENT_ID: 'c' }, 'x')).toBeNull();
  });

  it('builds redirect URIs on this origin', () => {
    const c = authConfig(
      { VITE_OIDC_ISSUER: 'https://auth.app4.dog', VITE_OIDC_CLIENT_ID: 'web', VITE_OIDC_PROJECT_ID: ' 123 ' },
      'https://shop.app4.dog',
    );
    expect(c).toEqual({
      issuer: 'https://auth.app4.dog',
      clientId: 'web',
      projectId: '123',
      redirectUri: 'https://shop.app4.dog' + CALLBACK_PATH,
      postLogoutRedirectUri: 'https://shop.app4.dog/',
    });
    expect(authConfig({ VITE_OIDC_ISSUER: 'i', VITE_OIDC_CLIENT_ID: 'c', VITE_OIDC_PROJECT_ID: '' }, 'o')?.projectId).toBeUndefined();
  });

  it('requests the Zitadel project as audience', () => {
    expect(scopes()).toBe('openid email profile offline_access');
    expect(scopes('123')).toBe('openid email profile offline_access urn:zitadel:iam:org:project:id:123:aud');
  });

  it('user manager uses code flow (PKCE) with those settings', () => {
    const m = createUserManager(
      { issuer: 'https://auth.app4.dog', clientId: 'web', projectId: 'p', redirectUri: 'https://s/cb', postLogoutRedirectUri: 'https://s/' },
      sessionStorage,
    );
    expect(m.settings.authority).toBe('https://auth.app4.dog');
    expect(m.settings.client_id).toBe('web');
    expect(m.settings.response_type).toBe('code');
    expect(m.settings.redirect_uri).toBe('https://s/cb');
    expect(m.settings.post_logout_redirect_uri).toBe('https://s/');
    expect(m.settings.scope).toContain('urn:zitadel:iam:org:project:id:p:aud');
    expect(m.settings.automaticSilentRenew).toBe(true);
  });
});

describe('ApiClient bearer', () => {
  it('sends the access token when signed in, nothing when anonymous', async () => {
    const seen: (string | null)[] = [];
    const fetch = (async (_u: string, init: RequestInit = {}) => {
      seen.push(new Headers(init.headers).get('Authorization'));
      return new Response('{}', { status: 200 });
    }) as unknown as typeof globalThis.fetch;
    let tok: string | null = null;
    const api = new ApiClient({ fetch, token: () => tok });
    await api.me();
    tok = 'zitadel.jwt';
    await api.me();
    expect(seen).toEqual([null, 'Bearer zitadel.jwt']);
    await new ApiClient({ fetch }).productGet('x');
    expect(seen[2]).toBeNull();
  });
});

function user(over: Partial<User> = {}): User {
  return {
    access_token: 'at1',
    expired: false,
    profile: { sub: 's', iss: 'i', aud: 'a', exp: 0, iat: 0, email: 'rex@app4.dog', name: 'Rex' },
    state: undefined,
    ...over,
  } as unknown as User;
}

function fakeManager(initial: User | null) {
  const handlers: Record<string, (u?: User) => void> = {};
  const m = {
    getUser: vi.fn(async () => initial),
    signinRedirect: vi.fn(async () => {}),
    signinRedirectCallback: vi.fn(async () => user({ state: { returnTo: '/cart' } })),
    signoutRedirect: vi.fn(async () => {}),
    removeUser: vi.fn(async () => {}),
    events: {
      addUserLoaded: vi.fn((h) => void (handlers.loaded = h)),
      addUserUnloaded: vi.fn((h) => void (handlers.unloaded = h)),
      addAccessTokenExpired: vi.fn((h) => void (handlers.expired = h)),
    },
  };
  return { m: m as unknown as Manager, raw: m, handlers };
}

describe('auth store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    setAccessToken(null);
  });

  it('off when no manager', async () => {
    setManager(null);
    const s = useAuthStore();
    await s.init();
    expect(s.enabled).toBe(false);
    expect(s.signedIn).toBe(false);
    expect(await s.completeSignIn()).toBe('/');
    await s.signIn();
    await s.signOut();
  });

  it('restores a stored session and follows token renewals', async () => {
    const { m, handlers, raw } = fakeManager(user());
    setManager(m);
    const s = useAuthStore();
    await s.init();
    await s.init(); // idempotent: handlers registered once
    expect(raw.events.addUserLoaded).toHaveBeenCalledOnce();
    expect(s.enabled && s.signedIn).toBe(true);
    expect(s.profile).toEqual({ email: 'rex@app4.dog', name: 'Rex' });
    expect(getAccessToken()).toBe('at1');
    handlers.loaded!(user({ access_token: 'at2' }));
    expect(getAccessToken()).toBe('at2');
    handlers.expired!();
    expect(getAccessToken()).toBeNull();
    expect(s.signedIn).toBe(false);
    handlers.loaded!(user());
    handlers.unloaded!();
    expect(s.signedIn).toBe(false);
  });

  it('ignores an expired stored user; name falls back to given_name', async () => {
    setManager(fakeManager(user({ expired: true })).m);
    const s = useAuthStore();
    await s.init();
    expect(s.signedIn).toBe(false);
    expect(getAccessToken()).toBeNull();
    s.apply(user({ profile: { sub: 's', iss: 'i', aud: 'a', exp: 0, iat: 0, given_name: 'Rex' } } as Partial<User>));
    expect(s.profile).toEqual({ email: undefined, name: 'Rex' });
  });

  it('sign-in round trip keeps where the shopper was, only same-site paths', async () => {
    const { m, raw } = fakeManager(null);
    setManager(m);
    const s = useAuthStore();
    await s.signIn('/cart');
    expect(raw.signinRedirect).toHaveBeenCalledWith({ state: { returnTo: '/cart' } });
    expect(await s.completeSignIn()).toBe('/cart');
    expect(getAccessToken()).toBe('at1');
    for (const evil of ['//evil.example', 'https://evil.example', 42]) {
      raw.signinRedirectCallback.mockResolvedValueOnce(user({ state: { returnTo: evil } }));
      expect(await s.completeSignIn()).toBe('/');
    }
    raw.signinRedirectCallback.mockResolvedValueOnce(user());
    expect(await s.completeSignIn()).toBe('/');
  });

  it('sign-out clears locally, then ends the Zitadel session', async () => {
    const { m, raw } = fakeManager(user());
    setManager(m);
    const s = useAuthStore();
    await s.init();
    await s.signOut();
    expect(s.signedIn).toBe(false);
    expect(getAccessToken()).toBeNull();
    expect(raw.removeUser).toHaveBeenCalledOnce();
    expect(raw.signoutRedirect).toHaveBeenCalledOnce();
  });
});

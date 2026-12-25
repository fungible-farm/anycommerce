import { afterEach, describe, expect, it, vi } from 'vitest';
import { staffSso } from '@/auth/staff';

const TENANT = 'https://login.microsoftonline.com/t/v2.0';
const env = { VITE_STAFF_SSO_ISSUER: TENANT, VITE_STAFF_SSO_CLIENT_ID: 'spa', VITE_STAFF_SSO_SCOPE: 'api://t/commercerack-admin/access' };

afterEach(() => vi.unstubAllGlobals());

describe('staff SSO', () => {
  it('is off unless fully configured', () => {
    for (const k of Object.keys(env)) expect(staffSso({ ...env, [k]: ' ' }, 'https://s'), k).toBeNull();
  });

  it('asks Entra for the API scope with PKCE and keeps the state in this tab', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(JSON.stringify({ issuer: TENANT, authorization_endpoint: 'https://login.example/authorize' }), { headers: { 'content-type': 'application/json' } }));
    const assign = vi.fn();
    vi.stubGlobal('location', { ...location, assign });
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...location, assign } as never);
    void staffSso(env, 'https://shop.example')!.start();
    await vi.waitFor(() => expect(assign).toHaveBeenCalled());
    const p = new URL(assign.mock.calls[0]![0] as string).searchParams;
    expect(p.get('redirect_uri')).toBe('https://shop.example/admin');
    expect(p.get('scope')).toBe('openid profile api://t/commercerack-admin/access');
    expect(p.get('code_challenge_method')).toBe('S256');
    expect(Object.keys(sessionStorage).some((k) => k.startsWith('oidc.'))).toBe(true);
    expect(Object.keys(localStorage).some((k) => k.startsWith('oidc.'))).toBe(false);
  });
});

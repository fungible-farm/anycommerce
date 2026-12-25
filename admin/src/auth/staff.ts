// Staff sign-in with Microsoft Entra ID (code + PKCE) for /admin. The Entra access token is exchanged once for
// the backend's own staff session (docs/entra-admin.md in the backend) and then dropped.
import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts';

export interface StaffSso {
  /** Off to Microsoft; it comes back to /admin with ?code&state. */
  start(): Promise<void>;
  /** On the way back: the Entra access token for the backend's API. */
  finish(): Promise<string>;
}

interface StaffEnv {
  VITE_STAFF_SSO_ISSUER?: string;
  VITE_STAFF_SSO_CLIENT_ID?: string;
  VITE_STAFF_SSO_SCOPE?: string;
}

/** `null` (no Microsoft button) unless issuer, client id and the API's scope are all configured. */
export function staffSso(env: StaffEnv = import.meta.env, origin = location.origin): StaffSso | null {
  const [authority, client_id, scope] = [env.VITE_STAFF_SSO_ISSUER, env.VITE_STAFF_SSO_CLIENT_ID, env.VITE_STAFF_SSO_SCOPE].map((v) => v?.trim());
  if (!authority || !client_id || !scope) return null;
  const m = new UserManager({
    authority,
    client_id,
    redirect_uri: `${origin}/admin`,
    response_type: 'code',
    scope: `openid profile ${scope}`,
    stateStore: new WebStorageStateStore({ store: sessionStorage }), // PKCE verifier, for the round trip
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }), // the Entra token is never stored
  });
  return {
    start: () => m.signinRedirect(),
    finish: async () => (await m.signinRedirectCallback()).access_token,
  };
}

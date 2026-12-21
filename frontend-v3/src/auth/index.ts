// Customer SSO with Zitadel (OIDC authorization code + PKCE) via oidc-client-ts.
// The Zitadel access token is sent as-is as the storefront bearer (backend: docs/zitadel-sso.md);
// no backend exchange, no shared cookie: Zitadel's own session gives SSO across app4.dog properties.
import { UserManager, WebStorageStateStore } from 'oidc-client-ts';

export interface AuthConfig {
  issuer: string;
  clientId: string;
  /** Zitadel project id: adds the project to `aud` (the backend's CRK_OIDC_AUDIENCES). */
  projectId?: string;
  redirectUri: string;
  postLogoutRedirectUri: string;
}

export const CALLBACK_PATH = '/auth/callback';

interface AuthEnv {
  VITE_OIDC_ISSUER?: string;
  VITE_OIDC_CLIENT_ID?: string;
  VITE_OIDC_PROJECT_ID?: string;
}

/** `null` (SSO off) unless both issuer and client id are configured. */
export function authConfig(env: AuthEnv = import.meta.env, origin = globalThis.location?.origin ?? ''): AuthConfig | null {
  const issuer = env.VITE_OIDC_ISSUER?.trim();
  const clientId = env.VITE_OIDC_CLIENT_ID?.trim();
  if (!issuer || !clientId) return null;
  return {
    issuer,
    clientId,
    projectId: env.VITE_OIDC_PROJECT_ID?.trim() || undefined,
    redirectUri: origin + CALLBACK_PATH,
    postLogoutRedirectUri: origin + '/',
  };
}

export function scopes(projectId?: string): string {
  const s = ['openid', 'email', 'profile', 'offline_access'];
  if (projectId) s.push(`urn:zitadel:iam:org:project:id:${projectId}:aud`);
  return s.join(' ');
}

export function createUserManager(cfg: AuthConfig, storage: Storage = localStorage): UserManager {
  return new UserManager({
    authority: cfg.issuer,
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    post_logout_redirect_uri: cfg.postLogoutRedirectUri,
    response_type: 'code', // + PKCE (oidc-client-ts default)
    scope: scopes(cfg.projectId),
    userStore: new WebStorageStateStore({ store: storage }),
    automaticSilentRenew: true, // refresh token before expiry
  });
}

// Current access token for the API client (set by the auth store; module state keeps api free of pinia).
let current: string | null = null;
export function setAccessToken(t: string | null): void {
  current = t;
}
export function getAccessToken(): string | null {
  return current;
}

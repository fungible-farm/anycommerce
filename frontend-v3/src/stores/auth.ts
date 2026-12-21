import { defineStore } from 'pinia';
import type { User, UserManager } from 'oidc-client-ts';
import { authConfig, createUserManager, setAccessToken } from '@/auth';

/** The slice of oidc-client-ts's UserManager the store uses (tests inject a fake). */
export type Manager = Pick<UserManager, 'getUser' | 'signinRedirect' | 'signinRedirectCallback' | 'signoutRedirect' | 'removeUser'> & {
  events: Pick<UserManager['events'], 'addUserLoaded' | 'addUserUnloaded' | 'addAccessTokenExpired'>;
};

let manager: Manager | null | undefined;

/** Tests: inject a manager (or `null` for SSO off). */
export function setManager(m: Manager | null | undefined): void {
  manager = m;
}

function mgr(): Manager | null {
  if (manager === undefined) {
    const cfg = authConfig();
    manager = cfg ? createUserManager(cfg) : null;
  }
  return manager;
}

interface Profile {
  email?: string;
  name?: string;
}

export const useAuthStore = defineStore('auth', {
  state: () => ({ profile: null as Profile | null, ready: false }),
  getters: {
    enabled: () => mgr() !== null,
    signedIn: (s) => s.profile !== null,
  },
  actions: {
    apply(u: User | null) {
      const live = u && !u.expired ? u : null;
      setAccessToken(live?.access_token ?? null);
      this.profile = live ? { email: live.profile.email, name: live.profile.name ?? live.profile.given_name } : null;
    },
    async init() {
      const m = mgr();
      if (m && !this.ready) {
        m.events.addUserLoaded((u) => this.apply(u)); // silent renew → new token
        m.events.addUserUnloaded(() => this.apply(null));
        m.events.addAccessTokenExpired(() => this.apply(null));
        this.apply(await m.getUser());
      }
      this.ready = true;
    },
    /** Redirect to Zitadel; `returnTo` comes back through the OIDC state. */
    async signIn(returnTo = '/') {
      await mgr()?.signinRedirect({ state: { returnTo } });
    },
    /** On /auth/callback: finish the code + PKCE exchange; returns where to go next. */
    async completeSignIn(): Promise<string> {
      const m = mgr();
      if (!m) return '/';
      const u = await m.signinRedirectCallback();
      this.apply(u);
      const r = (u.state as { returnTo?: unknown } | undefined)?.returnTo;
      return typeof r === 'string' && r.startsWith('/') && !r.startsWith('//') ? r : '/';
    },
    /** Local sign-out + Zitadel end_session (global logout across properties). */
    async signOut() {
      const m = mgr();
      this.apply(null);
      if (m) {
        await m.removeUser();
        await m.signoutRedirect();
      }
    },
  },
});

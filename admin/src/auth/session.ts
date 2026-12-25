// Who is signed in. The server decides every permission; roles here only decide what to show.
import { reactive } from 'vue';
import { api, body, onExpired, token, type Schemas } from '@/api/client';

export type Role = Schemas['Role'];
const RANK: Record<Role, number> = { staff: 0, admin: 1, owner: 2 };

export const session = reactive({
  me: null as Schemas['Me'] | null,
  /** Why the sign-in page is showing, when it was not the person's choice. */
  notice: null as string | null,
});

export const allows = (role: Role) => !!session.me && RANK[session.me.role] >= RANK[role];

function forget() {
  token.clear();
  session.me = null;
}
onExpired(() => {
  forget();
  session.notice = 'Your session ended. Sign in again.';
});

/** `false` = not signed in. */
export async function restore(): Promise<boolean> {
  if (!token.get()) return false;
  session.me ??= await body(api.GET('/admin/api/v1/me'));
  return true;
}

async function open(t: { token: string }) {
  token.set(t.token);
  session.notice = null;
  await restore();
}

export const signInWithPassword = async (shop: string, email: string, password: string) =>
  open(await body(api.POST('/admin/api/v1/auth/login', { body: { shop, email, password } })));

/** Exchange an Entra access token; the role comes from Entra (403 without one). */
export const signInWithEntra = async (shop: string, access_token: string) =>
  open(await body(api.POST('/admin/api/v1/auth/entra', { body: { shop, access_token } })));

/** Ends the session on the server; the tab forgets it even if that fails. */
export async function signOut() {
  try {
    await api.POST('/admin/api/v1/auth/logout');
  } finally {
    forget();
    session.notice = null;
  }
}

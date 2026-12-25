// The admin API (/admin/api/v1), typed from the backend's OpenAPI document (`just admin-api-types`).
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const TOKEN = 'staff-token'; // this tab only
export const token = {
  get: () => sessionStorage.getItem(TOKEN),
  set: (t: string) => sessionStorage.setItem(TOKEN, t),
  clear: () => sessionStorage.removeItem(TOKEN),
};

let expired: () => void = () => {};
/** Called when the server no longer accepts the session's token. */
export const onExpired = (f: () => void) => {
  expired = f;
};

export const api = createClient<paths>({ baseUrl: location.origin, fetch: (r) => globalThis.fetch(r) });
api.use({
  onRequest({ request }) {
    const t = token.get();
    if (t) request.headers.set('Authorization', `Bearer ${t}`);
    return request;
  },
  async onResponse({ request, response }) {
    if (response.ok) return;
    const e = ((await response.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null)?.error;
    if (response.status === 401 && request.headers.has('Authorization')) expired();
    throw new ApiError(response.status, e?.code ?? `http_${response.status}`, e?.message ?? `The server answered ${response.status}.`);
  },
});

/** The body of a successful call; failures have already thrown `ApiError`. */
export const body = async <T>(call: Promise<{ data?: T }>): Promise<T> => (await call).data as T;

export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

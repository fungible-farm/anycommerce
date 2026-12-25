// vitest runs vite-plugin-wasm's browser loader in Node: serve its `/@fs/…/*.wasm` fetches from disk
// so tests load the real Rust core (no mocks). Plain JS: used by frontend-v3 and admin, needs neither's tsconfig.
import { readFileSync } from 'node:fs';

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('/@fs/') && url.endsWith('.wasm')) {
    return new Response(readFileSync(url.slice('/@fs'.length)), { headers: { 'content-type': 'application/wasm' } });
  }
  return realFetch(input, init);
};

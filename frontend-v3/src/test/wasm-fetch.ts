// vitest runs vite-plugin-wasm's browser loader in Node: serve its `/@fs/…/*.wasm` fetches from disk
// so tests load the real Rust core (no mocks).
import { readFileSync } from 'node:fs';

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url.startsWith('/@fs/') && url.endsWith('.wasm')) {
    return new Response(readFileSync(url.slice('/@fs'.length)), { headers: { 'content-type': 'application/wasm' } });
  }
  return realFetch(input, init);
}) as typeof fetch;

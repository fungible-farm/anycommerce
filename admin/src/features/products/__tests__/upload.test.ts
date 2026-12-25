// @vitest-environment node
// (jsdom's File cannot be sent with fetch)
import { beforeEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('location', { origin: 'https://admin.example' });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
});
const { upload } = await import('../upload');

const calls: { url: string; method: string; auth: string | null; type: string | null }[] = [];
const answers: unknown[] = [];
beforeEach(() => {
  calls.length = answers.length = 0;
  sessionStorage.setItem('staff-token', 'T');
  vi.stubGlobal('fetch', async (input: Request | string, init?: RequestInit) => {
    const r = new Request(input, init);
    calls.push({ url: r.url, method: r.method, auth: r.headers.get('authorization'), type: r.headers.get('content-type') });
    return new Response(JSON.stringify(answers.shift() ?? null));
  });
});
const photo = new File([new Uint8Array(8)], 'a.png', { type: 'image/png' });

it('sends the file to storage when the API asks for that, without the staff token', async () => {
  answers.push({ upload_id: 'u1', url: 'https://bucket.example/uploads/x?sig=1' }, null, { id: 'm1' });
  expect(await upload('p1', photo)).toEqual({ id: 'm1' });
  expect(calls.map((c) => `${c.method} ${c.url.replace('https://admin.example', '')}`)).toEqual([
    'POST /admin/api/v1/products/p1/media/uploads', 'PUT https://bucket.example/uploads/x?sig=1', 'POST /admin/api/v1/products/p1/media/uploads/u1',
  ]);
  expect(calls[1]).toMatchObject({ auth: null, type: 'image/png' });
});

it('sends it through the API otherwise', async () => {
  answers.push(null, { id: 'm1' });
  expect(await upload('p1', photo)).toEqual({ id: 'm1' });
  expect(calls[1]).toMatchObject({ auth: 'Bearer T', type: expect.stringMatching(/^multipart\/form-data; boundary=/) });
});

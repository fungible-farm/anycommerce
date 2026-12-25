import { afterEach, expect, it, vi } from 'vitest';
import { checkSheet, writeSheet } from '@/lib/core';
import { DATASETS, exportAll, outcome, progress, units } from '../files';

afterEach(() => vi.unstubAllGlobals());

it('joins the pages of an export', async () => {
  const pages = [{ csv: 'email\na@x.test\n', next: 'n1' }, { csv: 'b@x.test\n', next: null }];
  const urls: string[] = [];
  vi.stubGlobal('fetch', (r: Request) => {
    urls.push(new URL(r.url).pathname + new URL(r.url).search);
    return Promise.resolve(Response.json(pages[urls.length - 1]));
  });
  const heard: number[] = [];
  expect(await exportAll('customers', (n) => heard.push(n))).toBe('email\na@x.test\nb@x.test\n');
  expect(urls).toEqual(['/admin/api/v1/exports/customers', '/admin/api/v1/exports/customers?after=n1']);
  expect(heard).toEqual([1, 2]);
});

it('says where an import stands', () => {
  const i = { dataset: 'stock', status: 'checked', units: 300, changed: 0, unchanged: 0, failed: 0 } as Parameters<typeof outcome>[0];
  expect(outcome(i)).toBe('Waits for confirmation');
  expect(outcome({ ...i, status: 'running', changed: 100, unchanged: 100 })).toBe('66% done');
  expect(outcome({ ...i, status: 'done', changed: 299, failed: 1 })).toBe('299 changed, 0 already the same, 1 failed');
  expect(progress({ units: 0, changed: 0, unchanged: 0, failed: 0 })).toBe(100);
  expect([units(i), units({ dataset: 'products', units: 1 })]).toEqual(['300 rows', '1 product']);
});

it('checks files with the rules of the server', () => {
  expect(DATASETS.map((d) => d.value)).toEqual(['products', 'stock', 'customers', 'orders']);
  const s = checkSheet('customers', 'email,shoe\na@x.test,1\nno,\n', 'USD');
  expect(s).toEqual({ rows: 2, units: 1, errors: [{ line: 3, column: 'email', message: 'an email address' }], ignored: ['shoe'] });
  expect(writeSheet([['=1'], ['a,b']])).toBe('\'=1\n"a,b"\n');
});

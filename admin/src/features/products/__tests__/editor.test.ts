import { expect, it } from 'vitest';
import type { Schemas } from '@/api/client';
import { blank, dropped, regrid, toForm, toGrid, type Option } from '../editor';
import { parseChange, preview, toEdits } from '../prices';

const aud = (amount_minor: number) => ({ amount_minor, currency: 'AUD' });
const variant = (id: string, options: string[], price: number) => ({ id, product_id: 'p', title: options.join(' / '), options, price: aud(price), compare_at_price: null, sku: id.toUpperCase(), barcode: null, weight_g: 150, position: 0, available: 4 });
const shirt: Schemas['Product'] = {
  id: 'p', title: 'Shirt', handle: 'shirt', description: '', status: 'active', vendor: '', product_type: '', tags: [], seo_title: '', seo_description: '', media: [],
  created_at: '', updated_at: '', options: [{ name: 'Size', position: 0, values: ['S', 'M'] }] as Schemas['Product']['options'], variants: [variant('s', ['S'], 3500), variant('m', ['M'], 3600)],
};
const held = (variant_id: string, tracked: boolean) => ({ variant_id, tracked, allow_backorder: true, available: 4 }) as Schemas['StockRow'];
const opt = (name: string, values: string[], key = name): Option => ({ key, name, values });

it('two sizes and three colors make six variants that start with the first price', () => {
  const f = blank();
  f.rows[0]!.price = '35';
  const sizes = [opt('Size', ['S', 'M'])];
  const rows = regrid([], f.rows, sizes);
  const both = [...sizes, opt('Color', ['Red', 'Blue', 'Black'])];
  const six = regrid(sizes, rows, both);
  expect(six.map((r) => r.options.join('/'))).toEqual(['S/Red', 'S/Blue', 'S/Black', 'M/Red', 'M/Blue', 'M/Black']);
  expect(six.every((r) => r.price === '35')).toBe(true);
  const { grid } = toGrid({ ...f, options: both, rows: six }, 'AUD');
  expect(grid!.variants[5]).toMatchObject({ id: null, options: ['M', 'Black'], price_minor: 3500, sku: null });
});

it('keeps variants through a rename and an option without values yet', () => {
  const f = toForm(shirt, []);
  const renamed = [{ ...f.options[0]!, name: 'Größe' }, opt('Color', [])];
  expect(regrid(f.options, f.rows, renamed).map((r) => r.id)).toEqual(['s', 'm']);
});

it('round-trips a product, tracking included, and says what saving deletes', () => {
  const f = toForm(shirt, [held('s', true), held('m', false)]);
  expect(f.rows.map((r) => [r.price, r.available])).toEqual([['35.00', 4], ['36.00', null]]);
  const { grid } = toGrid(f, 'AUD');
  expect(grid!.options).toEqual([{ name: 'Size', values: ['S', 'M'] }]);
  expect(grid!.variants[1]).toMatchObject({ id: 'm', price_minor: 3600, sku: 'M', weight_g: 150, track_inventory: false, allow_backorder: true, inventory_quantity: 0 });
  expect(dropped(shirt, f)).toEqual([]);
  f.rows.pop();
  expect(dropped(shirt, f).map((v) => v.id)).toEqual(['m']);
});

it('names the variant with a bad price, and refuses what the server would', () => {
  const f = toForm(shirt, []);
  f.rows[1]!.price = 'x';
  expect(toGrid(f, 'AUD').problem).toMatchObject({ row: 'm', message: expect.stringMatching(/^M: /) });
  f.rows[1]!.price = '1';
  f.rows[1]!.sku = 'S';
  expect(toGrid(f, 'AUD').problem?.message).toBe('duplicate sku S');
});

it.each([
  ['percent', '-15', { type: 'percent', basis_points: -1500 }],
  ['percent', '7,5', { type: 'percent', basis_points: 750 }],
  ['amount', '-2.50', { type: 'amount', minor: -250 }],
  ['set', '20', { type: 'set', minor: 2000 }],
] as const)('reads a change of %s %s', (kind, text, change) => expect(parseChange(kind, text, 'AUD')).toEqual(change));
it.each([['percent', 'abc'], ['percent', ''], ['set', '-5'], ['amount', '--5']] as const)('refuses %s "%s"', (kind, text) => expect(() => parseChange(kind, text, 'AUD')).toThrow());

it('previews every price it will send, and only those that change', () => {
  const { lines } = preview([shirt], parseChange('percent', '-15', 'AUD'));
  expect(toEdits(lines)).toEqual([{ variant_id: 's', from_minor: 3500, to_minor: 2975 }, { variant_id: 'm', from_minor: 3600, to_minor: 3060 }]);
  expect(preview([shirt], { type: 'set', minor: 3500 }).lines.map((l) => l.variant_id)).toEqual(['m']);
  const all = preview([shirt], { type: 'amount', minor: -3550 });
  expect(all.lines).toEqual([]);
  expect(all.problem).toBe('Shirt, S: the price would be below zero');
});

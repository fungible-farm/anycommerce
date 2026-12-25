// Phase 2 acceptance (docs/admin-plan.md). A photo that goes straight to S3 is proven in the backend
// (`a_large_photo_goes_straight_to_storage`): this environment keeps images on disk.
import { deflateSync, crc32 } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import type { Page } from '@playwright/test';
import { accessible, direct, expect, storefront, test } from './fixtures';

const alice = { email: 'alice@corp.test', role: 'Commerce.Admin' } as const;

/** A PNG of random pixels: does not compress, so its size is close to width × height × 3. */
function png(width: number, height: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8); // 8 bits, RGB
  const rows = Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), randomBytes(width * 3)])));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

const type = async (page: Page, label: string, values: string[]) => {
  const box = page.getByRole('textbox', { name: label });
  for (const v of values) {
    await box.fill(v);
    await box.press('Enter');
  }
};
/** A product made on the screen; returns its handle. */
async function make(page: Page, title: string, price: string) {
  await page.goto('/admin/products/new');
  await page.getByRole('textbox', { name: /^Title/ }).fill(title);
  await page.getByLabel('Price of this product').fill(price);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
}
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
};

test('2 sizes and 3 colors make 6 variants; published, the product is in the store', async ({ page, signIn }) => {
  const handle = `shirt-${Date.now()}`;
  await signIn(alice);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Products' }).click();
  await page.getByRole('link', { name: 'New product' }).click();
  await page.getByRole('textbox', { name: /^Title/ }).fill('Lmao shirt');
  await page.getByLabel('Address').fill(handle);
  await page.getByLabel('Price of this product').fill('35');
  await page.getByRole('button', { name: 'Add option' }).click();
  await type(page, 'Values of Size', ['S', 'M']);
  await page.getByRole('button', { name: 'Add option' }).click();
  await type(page, 'Values of Color', ['Red', 'Blue', 'Black']);
  const variants = page.getByRole('region', { name: 'Variants' });
  await expect(variants.getByLabel(/^Price of /)).toHaveCount(6);
  await expect(variants.getByLabel('Price of M / Black')).toHaveValue('35');
  await variants.getByLabel('Price of M / Black').fill('36.50');
  await accessible(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
  await expect(variants.getByLabel('Price of M / Black')).toHaveValue('36.50');
  await accessible(page);
  await expect(storefront('GET', `/products/${handle}`)).rejects.toThrow('404'); // a draft

  await page.getByLabel('Status').click();
  await page.getByRole('option', { name: 'Active: in the store' }).click();
  await save(page);
  const live = await storefront<{ variants: { title: string; price: { amount_minor: number } }[] }>('GET', `/products/${handle}`);
  expect(live.variants.map((v) => v.title)).toEqual(['S / Red', 'S / Blue', 'S / Black', 'M / Red', 'M / Blue', 'M / Black']);
  expect(live.variants[5]!.price.amount_minor).toBe(3650);

  // a color goes: the page says what that deletes, and the other variants stay the same ones
  const colors = page.getByRole('textbox', { name: 'Values of Color' });
  await colors.focus();
  await colors.press('Backspace'); // selects the last one
  await colors.press('Backspace');
  await expect(page.getByTestId('dropped')).toHaveText('Saving deletes 2 variants.');
  await page.getByRole('link', { name: 'Orders' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('not saved');
  await page.getByRole('button', { name: 'Stay' }).click();
  await save(page);
  expect((await storefront<typeof live>('GET', `/products/${handle}`)).variants).toHaveLength(4);
});

test('an 8 MB photo uploads, and the order of images changes the main one in the store', async ({ page, signIn }) => {
  test.slow();
  const title = `Poster ${Date.now()}`;
  await signIn(alice);
  await expect(page.getByTestId('me-name')).toBeVisible();
  await make(page, title, '20');
  const big = png(1700, 1600);
  expect(big.length).toBeGreaterThan(8_000_000);
  await page.getByLabel('Image files').setInputFiles([{ name: 'big.png', mimeType: 'image/png', buffer: big }, { name: 'small.png', mimeType: 'image/png', buffer: png(40, 30) }]);
  const images = page.getByRole('region', { name: 'Images' });
  await expect(images.getByRole('listitem')).toHaveCount(2, { timeout: 60_000 });
  await images.getByLabel('Alt text of image 2').fill('The small one');
  await images.getByLabel('Alt text of image 2').blur();
  await expect(images.getByRole('img', { name: 'The small one' })).toBeVisible();
  await page.getByLabel('Status').click();
  await page.getByRole('option', { name: 'Active: in the store' }).click();
  await save(page);
  const handle = title.toLowerCase().replace(' ', '-');
  const media = async () => (await storefront<{ media: { alt: string; width: number }[] }>('GET', `/products/${handle}`)).media;
  expect((await media()).map((m) => m.width)).toEqual([1700, 40]);
  await images.getByRole('button', { name: 'Move image 2 earlier' }).click();
  await expect(images.getByRole('listitem').first()).toContainText('Main image');
  await expect(images.getByLabel('Alt text of image 1')).toHaveValue('The small one');
  expect((await media())[0]).toMatchObject({ width: 40, alt: 'The small one' });
  await accessible(page);

  await images.getByLabel('Image files').setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: Buffer.from('<html>') });
  await expect(images.getByRole('alert')).toContainText('page.png');
});

test('a bulk price change shows a preview, then changes exactly the selected products', async ({ page, signIn }) => {
  const mark = `sale${Date.now()}`;
  await signIn(alice);
  await expect(page.getByTestId('me-name')).toBeVisible();
  for (const [name, price] of [['A', '10'], ['B', '19.99'], ['C', '30']]) await make(page, `${mark} ${name}`, price!);
  await page.goto(`/admin/products?q=${mark}&sort=title`);
  const row = (name: string) => page.getByRole('row').filter({ hasText: `${mark} ${name}` });
  await expect(page.getByRole('link', { name: new RegExp(`^${mark}`) })).toHaveCount(3);
  await page.getByLabel(`Select ${mark} A`).click();
  await page.getByLabel(`Select ${mark} B`).click();
  await page.getByRole('button', { name: 'Change prices' }).click();
  await page.getByLabel('Percent').fill('-15');
  const seen = page.getByRole('table', { name: 'Price preview' });
  await expect(seen.getByRole('row')).toHaveCount(3);
  await expect(seen).toContainText('$8.50');
  await expect(seen).toContainText('$16.99');
  await expect(row('A').last()).toContainText('$10.00'); // nothing has changed yet
  await accessible(page);
  await page.getByRole('button', { name: 'Change 2 prices' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: '2 prices changed' })).toBeVisible();
  const list = page.getByRole('region', { name: 'Products' }).getByRole('row');
  await expect(list.filter({ hasText: `${mark} A` })).toContainText('$8.50');
  await expect(list.filter({ hasText: `${mark} B` })).toContainText('$16.99');
  await expect(list.filter({ hasText: `${mark} C` })).toContainText('$30.00');

  await page.getByRole('textbox', { name: 'Tag', exact: true }).fill('summer');
  await page.getByRole('button', { name: 'Add tag' }).click();
  await expect(list.filter({ hasText: 'summer' })).toHaveCount(2);
  await page.getByRole('link', { name: `${mark} A` }).click();
  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page.getByRole('heading', { name: `${mark} A (copy)` })).toBeVisible();
  await expect(page.getByLabel('Status')).toContainText('Draft');
});

test('a stock correction shows who, when and why', async ({ page, signIn }) => {
  const title = `Mug ${Date.now()}`;
  await signIn(alice);
  await expect(page.getByTestId('me-name')).toBeVisible();
  await make(page, title, '12');
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Stock' }).click();
  await page.getByLabel('Search', { exact: true }).fill(title);
  await page.getByRole('button', { name: 'Search', exact: true }).last().click();
  await expect(page.getByRole('region', { name: 'Stock' })).toContainText('Sold out');
  await accessible(page);
  await page.getByRole('link', { name: title }).click();
  const change = page.getByRole('region', { name: 'Change stock' });
  await change.getByLabel('What happened').click();
  await page.getByRole('option', { name: 'Received goods' }).click();
  await change.getByLabel('Quantity').fill('24');
  await change.getByRole('button', { name: 'Save' }).click();
  await expect(change.getByRole('status')).toContainText('24 available');
  await change.getByLabel('What happened').click();
  await page.getByRole('option', { name: 'Add or take away' }).click();
  await change.getByLabel('Quantity').fill('-2');
  await expect(change).toContainText('24 → 22');
  await change.getByLabel('Why').fill('Two were damaged');
  await change.getByRole('button', { name: 'Save' }).click();
  const latest = page.getByRole('region', { name: 'History' }).getByRole('listitem').first();
  await expect(latest).toContainText('Two were damaged');
  await expect(latest).toContainText('alice@corp.test');
  await expect(latest).toContainText('-2');
  expect(Date.now() - Date.parse((await latest.locator('time').getAttribute('datetime'))!)).toBeLessThan(60_000);
  await accessible(page);
});

test('a collection is filled in order and shown; a location opens and closes', async ({ page, signIn }) => {
  const mark = `set${Date.now()}`;
  await signIn(alice);
  await expect(page.getByTestId('me-name')).toBeVisible();
  for (const name of ['One', 'Two']) await make(page, `${mark} ${name}`, '5');
  await page.goto('/admin/collections');
  await accessible(page);
  await page.getByLabel('New collection').fill(mark);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByLabel('Find products to add').fill(mark);
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: `Add ${mark} One` }).click();
  await page.getByRole('button', { name: `Add ${mark} Two` }).click();
  await page.getByRole('button', { name: `Move ${mark} Two up` }).click();
  await page.getByLabel('Show in the store').click();
  await accessible(page);
  await save(page);
  await page.reload();
  await expect(page.getByRole('region', { name: 'Products' }).getByRole('link')).toHaveText([`${mark} Two`, `${mark} One`]);
  expect(await storefront<{ title: string }>('GET', `/collections/${mark}`)).toMatchObject({ title: mark });

  await page.goto('/admin/stock/locations');
  await page.getByLabel('New location').fill(mark);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  const place = page.getByRole('list', { name: 'Locations' }).getByRole('listitem').filter({ has: page.getByLabel(`Name of ${mark}`) });
  await place.getByRole('button', { name: 'Close' }).click();
  await expect(place).toContainText('Closed');
  await accessible(page);
  await place.getByRole('button', { name: `Delete ${mark}` }).click();
  await expect(place).toHaveCount(0);
});

test('staff can look and correct stock, but not change products', async ({ page, signIn }) => {
  await signIn({ email: 'sam@corp.test', role: 'Commerce.Staff' });
  await expect(page.getByTestId('me-role')).toHaveText('staff');
  await page.goto('/admin/products');
  await expect(page.getByRole('link', { name: 'New product' })).toHaveCount(0);
  await expect(page.getByLabel('Select all')).toHaveCount(0);
  await page.getByRole('region', { name: 'Products' }).getByRole('link').first().click();
  await expect(page.getByRole('textbox', { name: /^Title/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save' })).toHaveCount(0);
  await accessible(page);
  expect(await direct(page, 'POST', '/products/bulk', { product_ids: [crypto.randomUUID()], status: 'archived' })).toBe(403);
});

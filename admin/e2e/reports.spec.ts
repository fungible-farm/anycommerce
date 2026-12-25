// Phase 5 acceptance (docs/admin-plan.md): dashboard, reports, CSV files.
import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { accessible, expect, payOffline, placeOrder, shop, test } from './fixtures';

const alice = { email: 'alice@corp.test', role: 'Commerce.Admin' } as const;
const menu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
/** Orders in the last row of the sales table. */
const total = async (page: Page) => Number((await page.getByRole('region', { name: 'Sales' }).locator('tfoot td, tfoot th').nth(1).innerText()).replace(/\D/g, ''));
const saved = async (page: Page, button: string) => {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
};
const choose = (page: Page, name: string, text: string) =>
  page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const holds = async (page: Page, what: string) => {
  await page.getByLabel('What the file holds').click();
  await page.getByRole('option', { name: what }).click();
};

test('the dashboard names waiting work, and an order shows up in the sales report', async ({ page, signIn }) => {
  const paid = await placeOrder();
  await signIn(alice);
  await expect(page.getByTestId('sales-chart')).toBeVisible();
  await payOffline(page, paid.id, 1);
  await page.reload();
  const waiting = page.getByRole('region', { name: 'Waiting for you' });
  await expect(waiting.getByRole('link').first()).toBeVisible();
  const chart = page.getByTestId('sales-chart');
  await chart.focus();
  await page.keyboard.press('ArrowLeft'); // the last column: today
  await expect(page.getByTestId('chart-tip')).toContainText(/order/);
  await accessible(page);

  await menu(page, 'Reports').click();
  await expect(page.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(page.getByRole('region', { name: 'Sales' }).locator('tbody tr')).toHaveCount(1);
  const before = await total(page);
  await placeOrder();
  await page.reload();
  await expect.poll(() => total(page)).toBeGreaterThan(before);
  await accessible(page);
  const file = await saved(page, 'Download CSV');
  expect(file.name).toMatch(/^sales-.*\.csv$/);
  expect(file.text.replace('\ufeff', '').split('\n')[0]).toBe('From,Orders,Items,Subtotal,Discounts,Shipping,Tax,Total,Refunded,Net');

  const tabs = page.getByRole('navigation', { name: 'Reports' });
  await tabs.getByRole('link', { name: 'Products' }).click();
  await expect(page.getByRole('region', { name: 'Products sold' })).toContainText(shop.products[0].title);
  await expect(page.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  await accessible(page);
  await tabs.getByRole('link', { name: 'Stock' }).click();
  await expect(page.getByRole('region', { name: 'Stock', exact: true })).toContainText(shop.products[0].title);
  await accessible(page);
  await tabs.getByRole('link', { name: 'Discounts' }).click();
  await expect(page.getByText('in discounts on all orders')).toBeVisible();
  await accessible(page);
});

test('an export imported again changes nothing', async ({ page, signIn }) => {
  await signIn(alice);
  await menu(page, 'Import and export').click();
  const file = await saved(page, 'Export products');
  await expect(page.getByRole('status').first()).toHaveText('Products exported.');
  expect(file.text).toContain(shop.products[0].title);
  await choose(page, file.name, file.text);
  await expect(page.getByTestId('preview')).toContainText('0 problems');
  await accessible(page);
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.getByRole('button', { name: /^Import \d+ products?$/ }).click();
  await expect(page.getByTestId('outcome')).toContainText('0 changed');
  await expect(page.getByTestId('outcome')).not.toContainText('failed');
  await accessible(page);
});

test('a file with 3 bad rows lists all 3, and imports nothing until confirmed', async ({ page, signIn }) => {
  const n = Date.now();
  await signIn(alice);
  await menu(page, 'Import and export').click();
  await holds(page, 'Customers');
  await choose(page, 'bad.csv', 'name\nx\n');
  await expect(page.getByRole('alert')).toContainText('the column email is missing');
  await choose(page, 'people.csv', `email,first_name,accepts_marketing\ngood-${n}@x.test,Good${n},no\nbad,,\nother-${n}@x.test,,maybe\ngood-${n}@x.test,,\n`);
  const problems = page.getByRole('region', { name: 'Problems', exact: true });
  await expect(page.getByTestId('preview')).toHaveText('4 rows, 1 customer to import, 3 problems.');
  await expect(problems.locator('tbody tr')).toHaveCount(3);
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await expect(page.getByTestId('outcome')).toHaveText('Waits for confirmation');
  await expect(problems.locator('tbody tr')).toHaveCount(3);
  await accessible(page);
  const url = page.url();

  const found = async () => {
    await page.goto(`/admin/customers?q=Good${n}`);
    await expect(page.getByLabel('Search', { exact: true })).toHaveValue(`Good${n}`);
  };
  await found();
  await expect(page.getByText('No customer matches')).toBeVisible();
  await page.goto(url);
  await page.getByRole('button', { name: 'Import 1 customer' }).click();
  await expect(page.getByTestId('outcome')).toHaveText('1 changed, 0 already the same');
  await found();
  await expect(page.getByRole('link', { name: `Good${n}` })).toBeVisible();
});

test('a long import goes on batch by batch', async ({ page, signIn }) => {
  const n = Date.now();
  const rows = Array.from({ length: 250 }, (_, i) => `row${i}-${n}@x.test`);
  await signIn(alice);
  await menu(page, 'Import and export').click();
  await holds(page, 'Customers');
  await choose(page, 'long.csv', ['email', ...rows].join('\n'));
  await page.getByRole('button', { name: 'Upload and check' }).click();
  await page.getByRole('button', { name: 'Import 250 customers' }).click();
  await expect(page.getByTestId('outcome')).toHaveText('250 changed, 0 already the same', { timeout: 30_000 });
  await menu(page, 'Import and export').click();
  await expect(page.getByRole('region', { name: 'Imports' }).getByRole('listitem').first()).toContainText('long.csv');
  await accessible(page);
});

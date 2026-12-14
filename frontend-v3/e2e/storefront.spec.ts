import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const fx = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/catalog.json', import.meta.url)), 'utf8'));
import { formatMoney } from '../src/lib/money';

const usd = (amount_minor: number) => formatMoney({ amount_minor, currency: 'USD' }, 'en-US');

const dispenser = fx.products.find((p: { handle: string }) => p.handle === 'treat-dispenser');
const large = dispenser.variants.find((v: { title: string }) => v.title === 'Large');
const collection = fx.collections[0];

test('browse collection → product → add to cart → cart shows line and subtotal', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('collection-link').filter({ hasText: collection.title }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(collection.title);
  await expect(page.getByTestId('product-card')).toHaveCount(collection.products.length);

  await page.getByTestId('product-card').filter({ hasText: dispenser.title }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(dispenser.title);
  await page.getByLabel('Variant').selectOption({ label: large.title });
  await expect(page.getByTestId('product-price')).toHaveText(usd(large.price_minor));
  await page.getByLabel('Quantity').fill('2');
  await page.getByRole('button', { name: 'Add to cart' }).click();

  await expect(page).toHaveURL(/\/cart$/);
  const line = page.getByTestId('cart-line');
  await expect(line).toHaveCount(1);
  await expect(line).toContainText(dispenser.title);
  await expect(line).toContainText(large.title);
  await expect(line.getByTestId('line-qty')).toHaveText('2');
  await expect(page.getByTestId('cart-subtotal')).toHaveText(usd(large.price_minor * 2));
  await expect(page.getByTestId('cart-count')).toHaveText('2');
});

test('search finds a product by title substring', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('searchbox', { name: 'Search products' }).fill('rope');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page).toHaveURL(/\/search\?q=rope/);
  const cards = page.getByTestId('product-card');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Chew Rope');
});

test('search with no match shows empty state', async ({ page }) => {
  await page.goto('/search?q=zzz-no-such-thing');
  await expect(page.getByTestId('search-empty')).toBeVisible();
});

test('unknown product shows not-found UI', async ({ page }) => {
  await page.goto('/products/does-not-exist');
  await expect(page.getByTestId('not-found')).toContainText('Product not found');
});

test('cart survives reload', async ({ page }) => {
  await page.goto('/products/chew-rope');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  const subtotal = usd(fx.products[1].variants[0].price_minor);
  await expect(page.getByTestId('cart-subtotal')).toHaveText(subtotal);

  await page.reload();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  await expect(page.getByTestId('cart-subtotal')).toHaveText(subtotal);
  await expect(page.getByTestId('cart-count')).toHaveText('1');
});

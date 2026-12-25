// Phase 3 acceptance (docs/admin-plan.md): settings and promotions.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { components } from '../src/api/schema';
import { accessible, expect, placeOrder, shop, storefront, test } from './fixtures';

type Cart = components['schemas']['Cart'];
const alice = { email: 'alice@corp.test', role: 'Commerce.Admin' } as const;
const olga = { email: 'olga@corp.test', role: 'Commerce.Owner' } as const;
const MAIL = fileURLToPath(new URL('../../.e2e/mail', import.meta.url));

/** A cart with one of the shop's first product. */
async function cart(quantity = 1): Promise<Cart> {
  const product = await storefront<{ variants: { id: string }[] }>('GET', `/products/${shop.products[0].handle}`);
  const { id } = await storefront<Cart>('POST', '/carts');
  return storefront<Cart>('POST', `/carts/${id}/lines`, { variant_id: product.variants[0]!.id, quantity });
}
const pick = async (page: Page, label: string, option: string) => {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByPlaceholder('Search…').fill(option);
  await page.getByRole('option', { name: option, exact: true }).click();
  await page.keyboard.press('Escape');
};
const open = async (page: Page, tab: string) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: tab }).click();
  await expect(page).toHaveURL(new RegExp(`/settings/${tab.toLowerCase()}$`)); // the Shop page has fields of the same names
  await expect(page.getByRole('heading', { name: 'Shop', exact: true })).toHaveCount(0);
};
const dollars = (minor: number) => (minor / 100).toFixed(2);

test('the price check of a new shipping rate matches the store’s checkout to the cent', async ({ page, signIn }) => {
  const zone = `Iceland ${Date.now()}`;
  await signIn(alice);
  await open(page, 'Taxes');
  await page.getByLabel('Name').fill(`VSK ${zone}`);
  await pick(page, 'Country', 'Iceland');
  await page.getByLabel('Percent').fill('24.55');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('list', { name: 'Tax rates' })).toContainText(`VSK ${zone}`);
  await accessible(page);

  await open(page, 'Shipping');
  await page.getByRole('button', { name: 'New zone' }).click();
  await page.getByLabel('Zone name').fill(zone);
  await pick(page, 'Countries', 'Iceland');
  await page.getByRole('button', { name: 'Save zone' }).click();
  await page.getByRole('button', { name: `Add rate to ${zone}` }).click();
  await page.getByLabel('Rate name').fill('Puffin post');
  await page.getByLabel(/^Price \(/).fill('13.37');
  await accessible(page);
  await page.getByRole('button', { name: 'Save rate' }).click();
  await expect(page.getByRole('list', { name: `Rates of ${zone}` })).toContainText('13.37');

  // the store
  const { id, totals } = await cart(3);
  const to = { first_name: 'Björk', last_name: 'J', line1: 'Laugavegur 1', city: 'Reykjavík', region: '', postal_code: '101', country: 'IS' };
  await storefront('PATCH', `/carts/${id}`, { email: 'bjork@example.com', shipping_address: to });
  const [rate] = await storefront<{ rate_id: string }[]>('GET', `/carts/${id}/shipping_rates`);
  const priced = await storefront<Cart>('PATCH', `/carts/${id}`, { shipping_rate_id: rate!.rate_id });
  expect(priced.totals.tax.amount_minor).toBeGreaterThan(0);

  const check = page.getByRole('region', { name: 'Price check' });
  await pick(page, 'Country', 'Iceland');
  await check.getByLabel(/^Goods/).fill(dollars(totals.subtotal.amount_minor));
  const way = check.getByRole('list').getByRole('listitem');
  await expect(way).toHaveCount(1);
  for (const amount of [priced.totals.shipping, priced.totals.tax, priced.totals.total]) await expect(way).toContainText(dollars(amount.amount_minor));
  await accessible(page);

  await page.getByRole('button', { name: `Delete zone ${zone}` }).click();
  await page.getByRole('button', { name: 'Delete with its rates' }).click();
  await expect(way).toContainText('Nothing ships there');
  await open(page, 'Taxes');
  await page.getByRole('button', { name: `Delete VSK ${zone}` }).click();
  await expect(page.getByText(`VSK ${zone}`)).toHaveCount(0);
});

test('a discount code works at checkout and stops at its limit', async ({ page, signIn }) => {
  const code = `ONCE${Date.now()}`;
  await signIn(alice);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Discounts' }).click();
  await page.getByRole('link', { name: 'New discount' }).click();
  await page.getByRole('textbox', { name: 'Code' }).fill(code);
  await page.getByLabel('Percent off').fill('12.5');
  await page.getByLabel('Uses in total').fill('1');
  await accessible(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: code })).toBeVisible();
  await expect(page.getByText('active', { exact: true })).toBeVisible();

  const buy = async () => {
    const { id } = await cart();
    const c = await storefront<Cart>('POST', `/carts/${id}/discount_codes`, { code: code.toLowerCase() });
    expect(c.totals.discount.amount_minor).toBe(Math.floor(c.totals.subtotal.amount_minor / 8));
    await storefront('PATCH', `/carts/${id}`, {
      email: 'saver@example.com',
      shipping_address: { first_name: 'Ada', last_name: 'L', line1: '1 Main St', city: 'Springfield', region: 'IL', postal_code: '62701', country: 'US' },
    });
    const [rate] = await storefront<{ rate_id: string }[]>('GET', `/carts/${id}/shipping_rates`);
    await storefront('PATCH', `/carts/${id}`, { shipping_rate_id: rate!.rate_id });
    return storefront('POST', `/carts/${id}/checkout`);
  };
  await buy();
  await expect(buy()).rejects.toThrow(/discount_codes → 4\d\d/);
  await page.getByRole('link', { name: 'Discounts' }).click();
  const row = page.getByRole('listitem').filter({ hasText: code });
  await expect(row).toContainText('1 of 1 used');
  await expect(row.getByText('used up', { exact: true })).toBeVisible();
  await accessible(page);
});

test('a gift card is issued, used by its code, changed and turned off', async ({ page, signIn }) => {
  await signIn(alice);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Gift cards' }).click();
  await page.getByLabel(/^Amount/).fill('5');
  await page.getByLabel('Note for staff').fill('Sorry about the delay');
  await page.getByRole('button', { name: 'Issue' }).click();
  const code = await page.getByTestId('gift-code').innerText();
  await accessible(page);
  const { id } = await cart();
  const c = await storefront<Cart>('POST', `/carts/${id}/gift_cards`, { code });
  expect(c.totals.gift_cards.amount_minor).toBe(500);
  await page.getByRole('link', { name: `Ends in ${code.slice(-4)}` }).first().click();
  await page.getByLabel(/^Add or take off/).fill('-1.50');
  await page.getByLabel('Reason').fill('Typed too much');
  await page.getByRole('button', { name: 'Change' }).click();
  await expect(page.getByTestId('balance')).toContainText('3.50');
  await expect(page.getByRole('region', { name: 'History' })).toContainText('Typed too much');
  await accessible(page);
  await page.getByRole('button', { name: 'Turn off' }).click();
  await expect(page.getByRole('button', { name: 'Turn on' })).toBeVisible();
  const other = await cart();
  await expect(storefront('POST', `/carts/${other.id}/gift_cards`, { code })).rejects.toThrow('gift_cards → 4');
});

test('a revoked API key stops working on its next request', async ({ page, signIn, request }) => {
  const name = `sync ${Date.now()}`;
  await signIn(alice);
  await open(page, 'Access');
  await page.getByLabel('Name of the new key').fill(name);
  await page.getByRole('button', { name: 'Create' }).click();
  const headers = { authorization: `Bearer ${await page.getByTestId('new-key').innerText()}` };
  expect((await request.get('/admin/api/v1/me', { headers })).status()).toBe(200);
  await accessible(page);
  await page.getByRole('button', { name: `Revoke ${name}` }).click();
  await page.getByRole('button', { name: 'Stop it for good' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Revoked');
  expect((await request.get('/admin/api/v1/me', { headers })).status()).toBe(401);
});

test('an edited email is used for the next order', async ({ page, signIn }) => {
  const mark = `Cheers-${Date.now()}`;
  await signIn(alice);
  await open(page, 'Emails');
  await page.getByLabel('Message').fill('{{ order.nope }}');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Subject').fill(`${mark} {{ order.number }}`);
  await page.getByLabel('Message').fill('Dear {{ order.shipping_address.first_name }},\n\nthank you!');
  await page.getByRole('button', { name: 'Preview' }).click();
  await expect(page.getByTestId('subject')).toHaveText(`${mark} 1001`);
  await expect(page.frameLocator('iframe[title="The email"]').getByText('Dear Ada,')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toContainText('The next email uses it');
  await accessible(page);
  const order = await placeOrder();
  const sent = () => readdirSync(MAIL).filter((f) => f.endsWith('.eml')).map((f) => readFileSync(`${MAIL}/${f}`, 'utf8'));
  await expect.poll(() => sent().some((m) => m.includes(`Subject: ${mark} ${order.number}`) && m.includes('Dear Ada,')), { timeout: 20_000 }).toBe(true);
  await page.getByRole('button', { name: 'Use the built-in wording' }).click();
  await expect(page.getByRole('status')).toContainText('built-in');
});

test('shop details, domains and people; staff see none of it', async ({ page, signIn }) => {
  const domain = `shop-${Date.now()}.example.com`;
  await signIn(olga);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Settings' }).click();
  await page.getByLabel('Contact email').fill('help@example.com');
  await pick(page, 'Time zone', 'Australia/Sydney');
  await page.getByRole('region', { name: 'Shop' }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('status')).toHaveText('Saved.');
  await page.getByLabel('New domain').fill(domain);
  await page.getByRole('button', { name: 'Add' }).click();
  await page.getByRole('button', { name: `Remove ${domain}` }).click();
  await expect(page.getByText(domain)).toHaveCount(0);
  await accessible(page);
  await page.reload();
  await expect(page.getByLabel('Contact email')).toHaveValue('help@example.com');
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name: 'Access' }).click();
  await expect(page.getByRole('region', { name: 'Staff' })).toContainText('olga@corp.test (you)');

  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await signIn({ email: 'sam@corp.test', role: 'Commerce.Staff' });
  await expect(page.getByRole('link', { name: 'Discounts' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
  await page.goto('/admin/settings');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});

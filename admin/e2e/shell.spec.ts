// Phase 0 acceptance (docs/admin-plan.md): sign-in, roles, the orders desk and the audit log.
import { accessible, direct, expect, placeOrder, shop, test } from './fixtures';

test('Microsoft sign-in lands on orders; an account with no role is refused', async ({ page, signIn }) => {
  await placeOrder();
  await signIn({ email: 'stranger@corp.test' });
  await expect(page.getByRole('alert')).toContainText('has no role in this shop');
  await expect(page).toHaveURL(/\/admin\/sign-in$/);
  await accessible(page);

  await signIn({ email: 'alice@corp.test', role: 'Commerce.Admin' });
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await expect(page.getByRole('link', { name: /^#\d+$/ }).first()).toBeVisible();
  await expect(page.getByTestId('me-name')).toHaveText('alice@corp.test');
  await expect(page.getByTestId('shop-name')).toHaveText(shop.shop.name);
  await accessible(page);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('admin-sso')).toBeVisible();
  await page.goto('/admin/orders');
  await expect(page.getByTestId('admin-sso')).toBeVisible();
});

test('staff do not see admin actions, and the API refuses them if called directly', async ({ page, signIn }) => {
  await signIn({ email: 'sam@corp.test', role: 'Commerce.Staff' });
  await expect(page.getByTestId('me-role')).toHaveText('staff');
  const menu = page.getByRole('navigation', { name: 'Main' });
  await expect(menu.getByRole('link', { name: 'Orders' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Audit log' })).toHaveCount(0);
  await page.goto('/admin/audit-log');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await accessible(page);
  expect(await direct(page, 'GET', '/audit-log')).toBe(403);
  expect(await direct(page, 'POST', '/api-keys', { name: 'x', role: 'staff' })).toBe(403);
});

test('marking an order shipped appears in the audit log with the person’s name', async ({ page, signIn }) => {
  const o = await placeOrder();
  await signIn({ email: 'alice@corp.test', role: 'Commerce.Admin' });
  await page.getByRole('link', { name: `#${o.number}` }).click();
  await expect(page.getByTestId('order-status')).toContainText('unfulfilled');
  const items = page.getByRole('region', { name: 'Items' });
  expect(await items.evaluate((e) => e.scrollHeight <= e.clientHeight + 1), 'card not clipped').toBe(true);
  await page.getByLabel('Tracking number (optional)').fill('AP123');
  await page.getByRole('button', { name: 'Ship, unpaid' }).click();
  await expect(page.getByTestId('order-status')).not.toContainText('unfulfilled');
  await expect(page.getByTestId('ship')).toHaveCount(0);

  await page.getByRole('link', { name: 'Audit log' }).click();
  const row = page.getByRole('row').filter({ hasText: `/orders/${o.id}/fulfillments` });
  await expect(row).toContainText('alice@corp.test');
  await expect(row).toContainText('Shipped items of an order');
  await expect(page.getByRole('row').filter({ hasText: 'Signed in' }).first()).toContainText('alice@corp.test');
  await accessible(page);
});

test('a deep link survives sign-in, and an ended session asks for sign-in again', async ({ page, idp }) => {
  idp.person = { email: 'alice@corp.test', role: 'Commerce.Admin' };
  await page.goto('/admin/audit-log');
  await page.getByTestId('admin-sso').click();
  await expect(page).toHaveURL(/\/admin\/audit-log$/);

  await expect(page.getByRole('row').nth(1)).toBeVisible();
  expect(await direct(page, 'POST', '/auth/logout')).toBeLessThan(300);
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('alert')).toContainText('session ended');
  await expect(page.getByTestId('admin-sso')).toBeVisible();
});

test('on the shop’s own machine the owner password works, on a phone-sized screen', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${baseURL!.replace('localhost', '127.0.0.1')}/admin/`);
  await page.getByLabel('Email').fill(shop.owner.email);
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong shop, email or password');
  await page.getByLabel('Password').fill(shop.owner.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Orders', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await accessible(page);
});

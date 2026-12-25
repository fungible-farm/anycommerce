// Phase 1 acceptance (docs/admin-plan.md). A card refund reaching the provider once is proven in the backend
// (`card_refund_reaches_stripe_once_…`): this environment has no Stripe.
import { accessible, direct, expect, openOrders, payOffline, placeOrder, shop, stock, test } from './fixtures';

const alice = { email: 'alice@corp.test', role: 'Commerce.Admin' } as const;
const sku: string = shop.products[0].variants[0].sku;

test('an order is found by number, email and SKU, and the view can be saved', async ({ page, signIn }) => {
  const email = `find-${Date.now()}@example.com`;
  const o = await placeOrder(email);
  await signIn(alice);
  await openOrders(page);
  const link = page.getByRole('link', { name: `#${o.number}` });
  const search = page.getByLabel('Search');
  for (const text of [String(o.number), `#${o.number}`, email.toUpperCase(), sku.toLowerCase()]) {
    await search.fill(text);
    await search.press('Enter');
    await expect(page).toHaveURL((u) => u.searchParams.get('q') === text);
    await expect(link).toBeVisible();
  }
  await search.fill('no-such-order');
  await search.press('Enter');
  await expect(page.getByText('No order matches')).toBeVisible();

  await search.fill(email);
  await search.press('Enter');
  await page.getByLabel('Name this view').fill('Mine');
  await page.getByRole('button', { name: 'Save' }).click();
  const views = page.getByRole('navigation', { name: 'Views' });
  await views.getByRole('button', { name: 'All' }).click();
  await expect(page).toHaveURL(/\/admin\/orders$/);
  await page.reload();
  await views.getByRole('button', { name: 'Mine', exact: true }).click();
  await expect(search).toHaveValue(email);
  await expect(page.getByRole('link', { name: /^#\d+$/ })).toHaveCount(1);
  await accessible(page);
});

test('one of three items ships, then the rest; notes and tags stay on the desk', async ({ page, signIn }) => {
  const o = await placeOrder('parts@example.com', 3);
  await signIn(alice);
  await openOrders(page);
  await page.getByRole('link', { name: `#${o.number}` }).click();
  const status = page.getByTestId('order-status');
  await page.getByLabel(/^Quantity of .* to ship$/).fill('1');
  await page.getByLabel('Tracking number (optional)').fill('AP1');
  await page.getByLabel('Carrier (optional)').fill('AusPost');
  await page.getByRole('button', { name: 'Ship, unpaid' }).click();
  await expect(status).toContainText('partially fulfilled');
  await expect(page.getByText('1 of 3 shipped')).toBeVisible();
  const steps = page.getByRole('region', { name: 'Timeline' });
  await expect(steps).toContainText('Shipped 1 item');
  await expect(steps).toContainText('AusPost · AP1');

  await page.getByLabel('Add a note').fill('Second parcel on Monday');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(steps.getByRole('listitem').first()).toContainText('Second parcel on Monday');
  await expect(steps.getByRole('listitem').first()).toContainText('alice@corp.test');
  const tags = page.getByRole('region', { name: 'Tags' }).getByRole('textbox');
  await tags.fill('Backorder');
  await tags.press('Enter');
  await expect(page.getByRole('region', { name: 'Tags' })).toContainText('backorder');
  await accessible(page);

  await page.getByRole('button', { name: 'Ship, unpaid' }).click();
  await expect(page.getByText('3 of 3 shipped')).toBeVisible();
  await expect(status).not.toContainText('partially');
  await expect(page.getByTestId('ship')).toHaveCount(0);
});

test('a refund cannot exceed what was paid, counts once, and restocks', async ({ page, signIn }) => {
  const o = await placeOrder('refund@example.com', 2);
  await signIn(alice);
  await openOrders(page);
  await page.getByRole('link', { name: `#${o.number}` }).click();
  await expect(page.getByRole('region', { name: 'Refund', exact: true })).toHaveCount(0);
  const total = await page.evaluate(
    async (id) =>
      (await (await fetch(`/admin/api/v1/orders/${id}`, { headers: { authorization: `Bearer ${sessionStorage.getItem('staff-token')}` } })).json()).total.amount_minor as number,
    o.id,
  );
  await payOffline(page, o.id, total);
  await page.reload();
  await page.getByRole('button', { name: 'Ship', exact: true }).click();
  await expect(page.getByText('2 of 2 shipped')).toBeVisible();

  const refund = page.getByTestId('refund');
  await refund.getByLabel(/^Amount/).fill(((total + 1) / 100).toFixed(2));
  await refund.getByRole('button', { name: 'Refund' }).click();
  await expect(refund).toContainText('At most');
  // … and the server refuses it too
  expect(await direct(page, 'POST', `/orders/${o.id}/refunds`, { id: crypto.randomUUID(), method: 'manual', amount_minor: total + 1 })).toBe(409);

  await refund.getByLabel(/^Amount/).fill('5.00');
  await refund.getByLabel(/to put back$/).fill('1');
  await refund.getByLabel('Reason (staff only)').fill('Torn');
  await accessible(page);
  await refund.getByRole('button', { name: 'Refund' }).dblclick();
  await expect(page.getByRole('status').filter({ hasText: 'Refunded' })).toContainText('5.00');
  await expect(page.getByTestId('order-status')).toContainText('partially refunded');
  const steps = page.getByRole('region', { name: 'Timeline' });
  await expect(steps.getByText(/^Refunded · /)).toHaveCount(1);
  await expect(steps).toContainText('1 item back in stock');
});

test('25 orders ship together, and the one that cannot is named', async ({ page, signIn }) => {
  test.slow();
  const email = `bulk-${Date.now()}@example.com`;
  await signIn(alice);
  await openOrders(page);
  await expect(page.getByTestId('me-name')).toBeVisible();
  await stock(page, 100);
  const placed: { id: string; number: number }[] = [];
  for (let i = 0; i < 25; i++) placed.push(await placeOrder(email));
  await page.goto(`/admin/orders?q=${email}`);
  await expect(page.getByRole('link', { name: /^#\d+$/ })).toHaveCount(25);
  expect(await direct(page, 'POST', `/orders/${placed[7]!.id}/cancel`, { reason: 'changed mind' })).toBe(200); // meanwhile, by someone else
  await page.getByLabel('Select all').click();
  const bar = page.getByRole('group', { name: 'Selected orders' });
  await expect(bar).toContainText('25 orders selected');
  await bar.getByRole('button', { name: 'Ship' }).click();
  const result = page.getByRole('status');
  await expect(result).toContainText('24 orders shipped, 1 failed');
  await expect(result.getByRole('listitem')).toHaveText([new RegExp(`^#${placed[7]!.number}: .*only open orders can be fulfilled`)]);
  await accessible(page);

  await page.getByLabel('Select all').click();
  await bar.getByLabel('Tag to add').fill('Christmas');
  await bar.getByRole('button', { name: 'Add tag' }).click();
  await expect(result).toContainText('25 orders tagged');
  await page.goto(`/admin/orders?q=${email}&tag=christmas&fulfillment_status=fulfilled`);
  await expect(page.getByRole('link', { name: /^#\d+$/ })).toHaveCount(24);
});

test('address, email, confirmation and paper', async ({ page, signIn }) => {
  const o = await placeOrder('typo@example.con');
  await signIn(alice);
  await openOrders(page);
  await page.getByRole('link', { name: `#${o.number}` }).click();
  const customer = page.getByRole('region', { name: 'Customer' });
  await customer.getByRole('button', { name: 'Edit' }).click();
  await customer.getByLabel('Email').fill('typo@example.com');
  await customer.getByLabel('City').fill('');
  await customer.getByRole('button', { name: 'Save' }).click();
  await expect(customer.getByTestId('contact')).toBeVisible(); // city is required
  await accessible(page);
  await customer.getByLabel('City').fill('Chicago');
  await customer.getByRole('button', { name: 'Save' }).click();
  await expect(customer).toContainText('Chicago IL 62701');
  await expect(customer).toContainText('typo@example.com');
  await customer.getByRole('button', { name: 'Send confirmation again' }).click();
  await expect(page.getByRole('region', { name: 'Timeline' })).toContainText('Confirmation email sent again');

  await page.getByRole('link', { name: 'Packing slip' }).click();
  const sheet = page.getByRole('article', { name: `Order ${o.number}` });
  await expect(sheet.getByRole('heading', { name: 'Packing slip' })).toBeVisible();
  await expect(sheet).toContainText('Chicago');
  await expect(sheet).not.toContainText('$');
  await accessible(page);
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('link', { name: 'Invoice' }).click();
  await expect(sheet).toContainText('Total');
  await expect(sheet).toContainText('$');
});

test('staff can ship but not refund or cancel', async ({ page, signIn }) => {
  const o = await placeOrder('staff@example.com');
  await signIn(alice);
  await openOrders(page);
  await expect(page.getByTestId('me-name')).toBeVisible();
  await payOffline(page, o.id, 100);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('admin-sso')).toBeVisible();
  await signIn({ email: 'sam@corp.test', role: 'Commerce.Staff' });
  await expect(page.getByTestId('me-role')).toHaveText('staff');
  await page.goto(`/admin/orders/${o.id}`);
  await expect(page.getByTestId('ship')).toBeVisible();
  await expect(page.getByTestId('refund')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
  expect(await direct(page, 'POST', `/orders/${o.id}/refunds`, { id: crypto.randomUUID(), method: 'manual', amount_minor: 1 })).toBe(403);
});

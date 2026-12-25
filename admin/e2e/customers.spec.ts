// Phase 4 acceptance (docs/admin-plan.md): customers.
import { accessible, direct, expect, payOffline, placeOrder, test } from './fixtures';

const alice = { email: 'alice@corp.test', role: 'Commerce.Admin' } as const;

test('a customer is found by part of a name, and their page lists their orders', async ({ page, signIn }) => {
  const n = Date.now();
  const email = `margaret-${n}@example.com`;
  await signIn(alice);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Customers' }).click();
  await page.getByRole('link', { name: 'New customer' }).click();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('First name').fill('Margaret');
  await page.getByLabel('Last name').fill(`Hamil${n}ton`);
  await accessible(page);
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: `Margaret Hamil${n}ton` })).toBeVisible();

  // guest orders with this email are theirs
  const [first, second] = [await placeOrder(email), await placeOrder(email, 2)];
  await payOffline(page, second.id, 1234);

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Customers' }).click();
  await page.getByLabel('Search', { exact: true }).fill(`garet hamil${n}`);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText('12.34');
  await expect(page.getByRole('region', { name: 'Customers' }).getByRole('link')).toHaveCount(1);
  await accessible(page);
  await row.getByRole('link').click();
  await expect(page.getByTestId('orders')).toHaveText('2');
  await expect(page.getByTestId('spent')).toContainText('12.34');
  const orders = page.getByRole('region', { name: 'Orders' });
  await expect(orders.getByRole('link')).toHaveText([`#${second.number}`, `#${first.number}`]);

  // contact, address, tags, notes
  const contact = page.getByRole('region', { name: 'Contact' });
  await contact.getByRole('button', { name: 'Edit' }).click();
  await contact.getByLabel('Phone').fill('+61 400 000 000');
  await contact.getByLabel('Accepts marketing').check();
  await contact.getByRole('button', { name: 'Save' }).click();
  await expect(contact).toContainText('Accepts marketing');
  await expect(contact).toContainText('+61 400 000 000');
  const addresses = page.getByRole('region', { name: 'Addresses' });
  await addresses.getByRole('button', { name: 'Add' }).click();
  await addresses.getByLabel('Address', { exact: true }).fill('1 Apollo Way');
  await addresses.getByRole('button', { name: 'Save address' }).click();
  await expect(addresses.getByTestId('address')).toBeVisible(); // a city is missing
  await addresses.getByLabel('City').fill('Houston');
  await addresses.getByLabel('State or region').fill('TX');
  await addresses.getByLabel('Postal code').fill('77058');
  await addresses.getByLabel('Country').click();
  await page.getByRole('option', { name: 'United States of America', exact: true }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0); // it closes with an animation
  await accessible(page);
  await addresses.getByRole('button', { name: 'Save address' }).click();
  await expect(addresses).toContainText('Default');
  await page.getByRole('textbox', { name: 'Tags' }).fill('VIP');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Tags saved.');
  await page.getByLabel('Add a note').fill('Prefers email');
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByRole('region', { name: 'Notes' })).toContainText('alice@corp.test');
  await accessible(page);

  // the order links back
  await orders.getByRole('link').first().click();
  await page.getByRole('link', { name: 'Orders and notes of this customer' }).click();
  await expect(page.getByRole('region', { name: 'Notes' })).toContainText('Prefers email');
});

test('erasing a customer removes personal data but keeps order totals', async ({ page, signIn }) => {
  const email = `erase-${Date.now()}@example.com`;
  await signIn(alice);
  const order = await placeOrder(email);
  await page.goto(`/admin/orders/${order.id}`);
  const items = page.getByRole('region', { name: 'Items' });
  const before = await items.innerText();
  await page.getByRole('link', { name: 'Orders and notes of this customer' }).click();
  const card = page.getByRole('region', { name: 'Erase personal data' });
  const erase = async () => {
    await card.getByRole('button', { name: 'Erase personal data' }).click();
    const go = card.getByRole('button', { name: 'Erase for good' });
    await expect(go).toBeDisabled();
    await card.getByRole('textbox').fill(email);
    await accessible(page);
    await go.click();
  };
  await erase();
  await expect(page.getByRole('alert')).toContainText('open orders first: 1');

  expect(await direct(page, 'POST', `/orders/${order.id}/cancel`, { reason: 'test' })).toBe(200);
  await page.reload();
  await erase();
  await expect(page).toHaveURL(/\/customers$/);
  await page.getByLabel('Search', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No customer matches')).toBeVisible();

  await page.goto(`/admin/orders/${order.id}`);
  await expect(items).toHaveText(/./);
  expect(await items.innerText()).toBe(before);
  const customer = page.getByRole('region', { name: 'Customer' });
  await expect(customer).toContainText('erased@erased.invalid');
  for (const gone of [email, 'Lovelace', '1 Main St', 'Springfield']) await expect(customer).not.toContainText(gone);
  await expect(customer).toContainText('IL');
});

test('staff may edit customers, but not erase them', async ({ page, signIn }) => {
  await signIn({ email: 'sam@corp.test', role: 'Commerce.Staff' });
  await placeOrder(`staff-${Date.now()}@example.com`);
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Customers' }).click();
  await page.getByRole('region', { name: 'Customers' }).getByRole('link').first().click();
  await expect(page.getByRole('button', { name: 'Add note' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Erase personal data' })).toHaveCount(0);
});

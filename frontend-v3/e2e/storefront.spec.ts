import { test, expect, type Page } from '@playwright/test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const fx = JSON.parse(readFileSync(fileURLToPath(new URL('./fixtures/catalog.json', import.meta.url)), 'utf8'));

/** Expected rendering of USD minor units (the wasm core formats en-US style: $1,234.56). */
const usd = (minor: number) =>
  `$${Math.floor(minor / 100).toLocaleString('en-US')}.${String(minor % 100).padStart(2, '0')}`;

const dispenser = fx.products.find((p: { handle: string }) => p.handle === 'treat-dispenser');
const large = dispenser.variants.find((v: { title: string }) => v.title === 'Large');
const rope = fx.products.find((p: { handle: string }) => p.handle === 'chew-rope');
const red = rope.variants[0];
const collection = fx.collections[0];
const [standard, express] = fx.shipping_zones[0].rates;
const ilTax = fx.tax_rates[0];

/** Owner login for admin calls: the demo's generated password (CRK_OWNER_PASSWORD), else the fixture's. */
const ownerPassword = process.env.CRK_OWNER_PASSWORD || fx.owner.password;

/** Mail sent by `commercerack worker`: Mailpit's API when MAILPIT_URL is set (`just demo`), else the
 *  `.eml` files of CRK_SMTP_URL=file://… (scripts/e2e-backend.sh). Each entry: headers + body text. */
const mailDir = process.env.E2E_MAIL_DIR ?? fileURLToPath(new URL('../../.e2e/mail', import.meta.url));
async function mails(): Promise<string[]> {
  const mailpit = process.env.MAILPIT_URL;
  if (mailpit) {
    const r = await fetch(`${mailpit}/api/v1/messages?limit=200`);
    const { messages } = (await r.json()) as { messages: { Subject: string; To: { Address: string }[] }[] };
    return messages.map((m) => `To: ${m.To.map((t) => t.Address).join(', ')}\nSubject: ${m.Subject}`);
  }
  return existsSync(mailDir)
    ? readdirSync(mailDir).filter((f) => f.endsWith('.eml')).map((f) => readFileSync(join(mailDir, f), 'utf8'))
    : [];
}

const shopper = {
  email: 'shopper@example.com', first: 'Ada', last: 'Lovelace', line1: '1 Main St', city: 'Springfield',
  country: 'US', region: 'IL', postal: '62701',
};
type Shopper = typeof shopper;

async function fillContact(page: Page, s: Partial<Shopper> = {}) {
  const a = { ...shopper, ...s };
  await page.getByLabel('Email').fill(a.email);
  await page.getByLabel('First name').fill(a.first);
  await page.getByLabel('Last name').fill(a.last);
  await page.getByLabel('Address', { exact: true }).fill(a.line1);
  await page.getByLabel('City').fill(a.city);
  await page.getByLabel('Country').selectOption(a.country);
  if (a.region) await page.getByLabel('State / province').selectOption(a.region);
  await page.getByLabel('Postal code').fill(a.postal);
  await page.getByRole('button', { name: 'Continue to shipping' }).click();
}

/** Cart → checkout → contact → first rate → review. */
async function toReview(page: Page, s: Partial<Shopper> = {}) {
  await page.getByTestId('checkout-link').click();
  await fillContact(page, s);
  // the cheapest quote is preselected once the rates arrive
  await expect(page.getByTestId('shipping-rates').getByRole('radio').first()).toBeChecked();
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await expect(page.getByTestId('review')).toBeVisible();
}

async function addToCart(page: Page, handle: string, qty = 1) {
  await page.goto(`/products/${handle}`);
  await page.getByLabel('Quantity').fill(String(qty));
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page).toHaveURL(/\/cart$/);
}

test('browse collection → product → add to cart → cart shows line and subtotal', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('collection-link').filter({ hasText: collection.title }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(collection.title);
  // collection order comes from the embedded `products` (single request)
  await expect(page.getByTestId('product-card')).toHaveCount(collection.products.length);
  await expect(page.getByTestId('product-card').first()).toContainText(dispenser.title);

  await page.getByTestId('product-card').filter({ hasText: dispenser.title }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(dispenser.title);
  await page.getByLabel(dispenser.options[0].name).selectOption({ label: large.title });
  await expect(page.getByTestId('product-price')).toHaveText(usd(large.price_minor));
  await page.getByLabel('Quantity').fill('2');
  await page.getByRole('button', { name: 'Add to cart' }).click();

  await expect(page).toHaveURL(/\/cart$/);
  const line = page.getByTestId('cart-line');
  await expect(line).toHaveCount(1);
  await expect(line).toContainText(dispenser.title);
  await expect(line).toContainText(large.title);
  await expect(line.getByTestId('line-qty')).toHaveValue('2');
  await expect(page.getByTestId('cart-subtotal')).toHaveText(usd(large.price_minor * 2));
  await expect(page.getByTestId('cart-count')).toHaveText('2');
});

test('quantity rules run in the wasm core: stock limits and sold-out variants', async ({ page }) => {
  await page.goto(`/products/${dispenser.handle}`);
  await page.getByLabel(dispenser.options[0].name).selectOption({ label: large.title });
  await page.getByLabel('Quantity').fill(String(large.inventory_quantity + 1));
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('alert')).toHaveText(`Only ${large.inventory_quantity} available`);
  await expect(page).toHaveURL(/\/products\//);

  await page.goto(`/products/${rope.handle}`);
  await page.getByLabel(rope.options[0].name).selectOption({ label: 'Blue' });
  await expect(page.getByTestId('stock')).toHaveText('Sold out');
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByRole('alert')).toHaveText('Sold out');
});

test('cart: change quantity and remove a line', async ({ page }) => {
  await addToCart(page, rope.handle, 1);
  await page.getByTestId('line-qty').fill('3');
  await page.getByTestId('line-qty').press('Enter');
  await expect(page.getByTestId('cart-subtotal')).toHaveText(usd(red.price_minor * 3));
  await expect(page.getByTestId('cart-count')).toHaveText('3');
  await page.getByRole('button', { name: `Remove ${rope.title}` }).click();
  await expect(page.getByTestId('cart-empty')).toBeVisible();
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

test('search is full-text over description and matches SKUs', async ({ page }) => {
  await page.goto('/search?q=size');
  await expect(page.getByTestId('product-card')).toHaveCount(1);
  await expect(page.getByTestId('product-card')).toContainText(dispenser.title);
  await page.goto(`/search?q=${large.sku}`);
  await expect(page.getByTestId('product-card')).toHaveCount(1);
  await expect(page.getByTestId('product-card')).toContainText(dispenser.title);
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
  await page.goto(`/products/${rope.handle}`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  const subtotal = usd(red.price_minor);
  await expect(page.getByTestId('cart-subtotal')).toHaveText(subtotal);

  await page.reload();
  await expect(page.getByTestId('cart-line')).toHaveCount(1);
  await expect(page.getByTestId('cart-subtotal')).toHaveText(subtotal);
  await expect(page.getByTestId('cart-count')).toHaveText('1');
});

test('full checkout: contact → shipping rate → tax → place order → confirmation (payment pending)', async ({ page }) => {
  await addToCart(page, rope.handle, 2);
  const subtotal = red.price_minor * 2;
  await page.getByTestId('checkout-link').click();
  await expect(page).toHaveURL(/\/checkout$/);

  // client-side validation comes from the Rust core
  await page.getByRole('button', { name: 'Continue to shipping' }).click();
  await expect(page.getByText('Enter a valid email address').or(page.getByText('Email is required'))).toBeVisible();
  await expect(page.getByText('Address is required')).toBeVisible();

  await page.getByLabel('Email').fill('shopper@example.com');
  await page.getByLabel('First name').fill('Ada');
  await page.getByLabel('Last name').fill('Lovelace');
  await page.getByLabel('Address', { exact: true }).fill('1 Main St');
  await page.getByLabel('City').fill('Springfield');
  await page.getByLabel('Country').selectOption('US');
  await page.getByLabel('State / province').selectOption('IL');
  await page.getByLabel('Postal code').fill('6270');
  await page.getByRole('button', { name: 'Continue to shipping' }).click();
  await expect(page.getByText('Postal code must look like 12345 or 12345-6789')).toBeVisible();
  await page.getByLabel('Postal code').fill('62701');
  await page.getByRole('button', { name: 'Continue to shipping' }).click();

  const rates = page.getByTestId('shipping-rates');
  await expect(rates).toContainText(`${standard.name} — ${usd(standard.price_minor)}`);
  await expect(rates).toContainText(`${express.name} — ${usd(express.price_minor)}`);
  await page.getByLabel(new RegExp(express.name)).check();
  await page.getByRole('button', { name: 'Continue to review' }).click();

  // tax: IL rate on the subtotal (shipping not taxable), half-even
  const tax = Math.round((subtotal * ilTax.rate_bps) / 10000);
  const total = subtotal + express.price_minor + tax;
  const review = page.getByTestId('review');
  await expect(review).toContainText('Ada Lovelace');
  await expect(review.getByTestId('cart-shipping')).toHaveText(usd(express.price_minor));
  await expect(review.getByTestId('cart-tax')).toHaveText(usd(tax));
  await expect(review.getByTestId('cart-total')).toHaveText(usd(total));
  await page.getByRole('button', { name: 'Place order' }).click();

  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);
  const conf = page.getByTestId('order-confirmation');
  await expect(conf.getByTestId('order-number')).toHaveText(/^\d+$/);
  await expect(conf).toContainText('shopper@example.com');
  await expect(conf.getByTestId('payment-status')).toHaveText('Payment pending');
  await expect(conf.getByTestId('order-line')).toContainText(`2 × ${rope.title}`);
  await expect(conf.getByTestId('order-total')).toHaveText(usd(total));
  await expect(page.getByTestId('cart-count')).toHaveText('0');

  // the confirmation is a stable URL (cart id = capability)
  await page.reload();
  await expect(page.getByTestId('order-total')).toHaveText(usd(total));
});

test('placing an order sends the confirmation email (worker → SMTP)', async ({ page }) => {
  await addToCart(page, rope.handle, 1);
  await toReview(page, { email: 'mail-check@example.com' });
  await page.getByRole('button', { name: 'Place order' }).click();
  const number = await page.getByTestId('order-number').textContent();
  await expect
    .poll(async () => (await mails()).some((m) => m.includes('mail-check@example.com') && m.includes(`#${number}`)), {
      timeout: 15_000,
      message: `order #${number} email in ${process.env.MAILPIT_URL ?? mailDir}`,
    })
    .toBe(true);
});

test('no shipping rate for the address: "we don\'t ship there", no way forward; a covered country quotes', async ({ page }) => {
  await addToCart(page, rope.handle, 1);
  await page.getByTestId('checkout-link').click();
  await fillContact(page, { country: 'JP', region: '', city: 'Tokyo', postal: '100-0001' });
  await expect(page.getByTestId('no-shipping')).toHaveText("We don't ship to this address.");
  await expect(page.getByTestId('free-shipping')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue to review' })).toBeDisabled();

  // back to the address: an international-zone country gets its rate
  const intl = fx.shipping_zones.find((z: { name: string }) => z.name === 'International').rates[0];
  await page.getByRole('button', { name: 'Change address' }).click();
  await fillContact(page, { country: 'GB', region: '', city: 'London', postal: 'SW1A 1AA' });
  await expect(page.getByTestId('shipping-rates')).toContainText(`${intl.name} — ${usd(intl.price_minor)}`);
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await expect(page.getByTestId('review').getByTestId('cart-shipping')).toHaveText(usd(intl.price_minor));
});

test('an unpaid or part-paid order stays reachable: reloading /checkout and a link on every page lead back until paid', async ({ page }) => {
  await addToCart(page, rope.handle, 1);
  await toReview(page);
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/orders\/[0-9a-f-]+$/);
  const orderUrl = page.url();
  const number = await page.getByTestId('order-number').textContent();

  await page.goto('/checkout'); // e.g. the shopper reloads during payment
  await expect(page).toHaveURL(orderUrl);
  await page.goto('/');
  const banner = page.getByTestId('pending-order');
  await expect(banner).toContainText(`Order #${number}`);
  await banner.getByRole('link').click();
  await expect(page).toHaveURL(orderUrl);
  await expect(page.getByTestId('payment-status')).toHaveText('Payment pending');

  // staff record a manual payment → the reminder goes away once the order page has seen it
  const cartId = orderUrl.split('/').pop();
  const ord = await (
    await page.request.get(`/storefront/api/v1/carts/${cartId}/order`, { headers: { 'x-shop-domain': fx.shop.domain } })
  ).json();
  const admin = `${process.env.API_URL ?? 'http://127.0.0.1:8080'}/admin/api/v1`;
  const { token } = await (
    await page.request.post(`${admin}/auth/login`, {
      data: { shop: fx.shop.handle, email: fx.owner.email, password: ownerPassword },
    })
  ).json();
  const capture = (amount_minor: number) =>
    page.request.post(`${admin}/orders/${ord.id}/transactions`, {
      headers: { authorization: `Bearer ${token}` },
      data: { event: { type: 'captured', amount_minor }, reference: 'e2e bank transfer' },
    });

  // part-paid (as when a gift card covers part of it): still awaiting payment, the rest is due
  expect((await capture(100)).ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId('payment-status')).toHaveText('Partially paid');
  await expect(page.getByTestId('order-due')).toHaveText(usd(ord.total.amount_minor - 100));
  await page.goto('/');
  await expect(page.getByTestId('pending-order')).toContainText(`Order #${number}`);
  await page.getByTestId('pending-order').getByRole('link').click();
  await expect(page).toHaveURL(orderUrl);

  expect((await capture(ord.total.amount_minor - 100)).ok()).toBe(true);
  await page.reload();
  await expect(page.getByTestId('payment-status')).toHaveText('Paid');
  await page.goto('/');
  await expect(page.getByTestId('pending-order')).toHaveCount(0);
});

test('editing the cart mid-checkout sends the shopper back through shipping; an emptied cart cannot be ordered', async ({ page }) => {
  await addToCart(page, rope.handle, 1);
  await toReview(page);
  await page.getByTestId('cart-link').click();
  await page.getByTestId('line-qty').fill('3');
  await page.getByTestId('line-qty').press('Enter');
  await expect(page.getByTestId('cart-subtotal')).toHaveText(usd(red.price_minor * 3));

  await page.getByTestId('checkout-link').click();
  await expect(page.getByLabel('Email')).toHaveValue(shopper.email); // contact kept
  await page.getByRole('button', { name: 'Continue to shipping' }).click();
  await expect(page.getByTestId('shipping-rates').getByRole('radio').first()).toBeChecked();
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await expect(page.getByTestId('review').getByTestId('cart-subtotal')).toHaveText(usd(red.price_minor * 3));

  await page.getByTestId('cart-link').click();
  await page.getByRole('button', { name: `Remove ${rope.title}` }).click();
  await expect(page.getByTestId('cart-empty')).toBeVisible();
  await page.goto('/checkout');
  await expect(page.getByRole('button', { name: 'Place order' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/cart$/);
});

test('discount code and gift card: on-screen totals add up in cart, review and order', async ({ page }) => {
  const admin = `${process.env.API_URL ?? 'http://127.0.0.1:8080'}/admin/api/v1`;
  const { token } = await (
    await page.request.post(`${admin}/auth/login`, {
      data: { shop: fx.shop.handle, email: fx.owner.email, password: ownerPassword },
    })
  ).json();
  const card = await (
    await page.request.post(`${admin}/gift_cards`, {
      headers: { authorization: `Bearer ${token}` },
      data: { initial_minor: 1000, note: 'e2e' },
    })
  ).json();

  await addToCart(page, rope.handle, 4);
  const subtotal = red.price_minor * 4;
  const discount = Math.floor((subtotal * fx.discount_codes[0].value) / 10000);
  await page.getByTestId('discount-input').fill('nope');
  await page.getByRole('button', { name: 'Apply code' }).click();
  await expect(page.getByTestId('discount-error')).toBeVisible();
  await page.getByTestId('discount-input').fill(fx.discount_codes[0].code.toLowerCase());
  await page.getByRole('button', { name: 'Apply code' }).click();
  await expect(page.getByTestId('applied-discount')).toContainText(fx.discount_codes[0].code);
  await expect(page.getByTestId('cart-discount')).toHaveText(`−${usd(discount)}`);
  await expect(page.getByTestId('cart-total')).toHaveText(usd(subtotal - discount));

  await toReview(page);
  const review = page.getByTestId('review');
  const shipping = subtotal - discount >= standard.free_over_minor ? 0 : standard.price_minor;
  const tax = Math.round(((subtotal - discount) * ilTax.rate_bps) / 10000);
  const total = subtotal - discount + shipping + tax;
  await expect(review.getByTestId('cart-discount')).toHaveText(`−${usd(discount)}`);
  await expect(review.getByTestId('cart-total')).toHaveText(usd(total));
  await review.getByTestId('gift-card-input').fill(card.code);
  await review.getByRole('button', { name: 'Apply gift card' }).click();
  await expect(review.getByTestId('applied-gift-card')).toContainText(card.last4);
  await expect(review.getByTestId('cart-gift-cards')).toHaveText(`−${usd(1000)}`);
  await expect(review.getByTestId('cart-due')).toHaveText(usd(total - 1000));

  await page.getByRole('button', { name: 'Place order' }).click();
  const conf = page.getByTestId('order-confirmation');
  await expect(conf.getByTestId('order-discount')).toHaveText(`−${usd(discount)}`);
  await expect(conf.getByTestId('order-total')).toHaveText(usd(total));
  await expect(conf.getByTestId('order-paid')).toHaveText(`−${usd(1000)}`);
  await expect(conf.getByTestId('order-due')).toHaveText(usd(total - 1000));
});

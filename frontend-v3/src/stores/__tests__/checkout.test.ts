import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { ApiError } from '@/api';

const api = vi.hoisted(() => ({
  cartDetail: vi.fn(),
  cartUpdate: vi.fn(),
  cartLineSet: vi.fn(),
  cartDiscountApply: vi.fn(),
  shippingRates: vi.fn(),
  checkout: vi.fn(),
  paymentIntent: vi.fn(),
}));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));

import { useCartStore, CART_ID_KEY } from '@/stores/cart';
import { useCheckoutStore, PENDING_ORDER_KEY } from '@/stores/checkout';

const usd = (amount_minor: number) => ({ amount_minor, currency: 'USD' });
const cart = (n = 1) => ({
  id: 'c1', lines: [{ variant_id: 'v1', quantity: n }], item_count: n, currency: 'USD',
  totals: { subtotal: usd(0), discount: usd(0), shipping: usd(0), tax: usd(0), total: usd(0) },
});
const address = {
  first_name: 'Ada', last_name: 'Lovelace', company: '', line1: '1 Main St', line2: '', city: 'Springfield',
  region: 'illinois', postal_code: '62701', country: 'us', phone: '',
};
const rates = [{ rate_id: 'r1', name: 'Standard', price: usd(500) }];

async function atShipping() {
  localStorage.setItem(CART_ID_KEY, 'c1');
  api.cartDetail.mockResolvedValue(cart());
  await useCartStore().load();
  api.cartUpdate.mockResolvedValue(cart());
  api.shippingRates.mockResolvedValue(rates);
  const s = useCheckoutStore();
  s.begin();
  await s.submitContact('ada@example.com', address);
  return s;
}

describe('checkout store (wasm state machine + REST)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('begin needs a non-empty cart', () => {
    const s = useCheckoutStore();
    s.begin();
    expect(s.step).toBe('cart');
    expect(s.error).toBe('Your cart is empty');
  });

  it('contact: invalid input → field errors from Rust, no API call', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart());
    await useCartStore().load();
    const s = useCheckoutStore();
    s.begin();
    expect(s.step).toBe('contact');
    await s.submitContact('nope', { ...address, country: 'ZZ' });
    expect(s.step).toBe('contact');
    expect(s.fieldErrors).toMatchObject({ email: 'Enter a valid email address', country: 'Unknown country ZZ' });
    expect(api.cartUpdate).not.toHaveBeenCalled();
  });

  it('contact: valid → PATCH normalized email/address, load rates', async () => {
    const s = await atShipping();
    expect(api.cartUpdate).toHaveBeenCalledWith('c1', {
      email: 'ada@example.com',
      shipping_address: { ...address, country: 'US', region: 'IL' },
    });
    expect(s.step).toBe('shipping');
    expect(s.rates).toEqual(rates);
  });

  it('contact: server 422 stays on contact with the message', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart());
    await useCartStore().load();
    api.cartUpdate.mockRejectedValue(new ApiError(422, 'invalid', 'email: invalid'));
    const s = useCheckoutStore();
    s.begin();
    await s.submitContact('ada@example.com', address);
    expect(s.step).toBe('contact');
    expect(s.error).toBe('email: invalid');
  });

  it('shipping: rate must be one of the quoted rates; selection PATCHes the cart', async () => {
    const s = await atShipping();
    await s.selectRate('nope');
    expect(s.step).toBe('shipping');
    expect(s.fieldErrors.shipping_rate_id).toBe('That shipping method is not available');
    await s.selectRate('r1');
    expect(api.cartUpdate).toHaveBeenLastCalledWith('c1', { shipping_rate_id: 'r1' });
    expect(s.step).toBe('payment');
  });

  it('no rate quotes for the address → "we don\'t ship there", stays on shipping', async () => {
    const s = await atShipping();
    s.rates = [];
    api.cartUpdate.mockClear();
    await s.selectRate(null);
    expect(s.step).toBe('shipping');
    expect(s.fieldErrors.shipping_rate_id).toBe("We don't ship to this address");
    expect(s.shipsFree).toBe(false);
    expect(api.cartUpdate).not.toHaveBeenCalled();
  });

  it('shops configured to ship free (VITE_SHOP_SHIPS_FREE) skip the rate', async () => {
    vi.stubEnv('VITE_SHOP_SHIPS_FREE', 'true');
    const s = await atShipping();
    expect(s.shipsFree).toBe(true);
    s.rates = [];
    api.cartUpdate.mockClear();
    await s.selectRate(null);
    expect(s.step).toBe('payment');
    expect(api.cartUpdate).not.toHaveBeenCalled();
  });

  it('placeOrder without a Stripe key → order placed, payment pending, cart forgotten', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', '');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    await s.placeOrder();
    expect(api.checkout).toHaveBeenCalledWith('c1');
    expect(api.paymentIntent).not.toHaveBeenCalled();
    expect(s.step).toBe('done');
    expect(s.state.payment).toBe('pending');
    expect(s.order?.number).toBe(1001);
    expect(s.orderCartId).toBe('c1');
    expect(localStorage.getItem(CART_ID_KEY)).toBeNull();
  });

  it('placeOrder with a Stripe key → payment intent, waits on payment step', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    await s.placeOrder();
    expect(api.paymentIntent).toHaveBeenCalledWith('o1', 'c1');
    expect(s.step).toBe('payment');
    expect(s.clientSecret).toBe('pi_secret');
    s.completePayment('paid');
    expect(s.step).toBe('done');
    expect(s.state.payment).toBe('paid');
  });

  it('Stripe key but backend without payments (404) → payment pending', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockRejectedValue(new ApiError(404, 'not_found', 'not found'));
    await s.placeOrder();
    expect(s.step).toBe('done');
    expect(s.state.payment).toBe('pending');
  });

  it('PayPal alone → waits on the payment step without a PaymentIntent', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', '');
    vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'cid');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    await s.placeOrder();
    expect(api.paymentIntent).not.toHaveBeenCalled();
    expect([s.step, s.clientSecret, s.error]).toEqual(['payment', null, null]);
  });

  it('card payments missing on the backend (404) leave PayPal on offer', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'cid');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockRejectedValue(new ApiError(404, 'not_found', 'not found'));
    await s.placeOrder();
    expect([s.step, s.error]).toEqual(['payment', null]);
  });

  it('checkout conflict (oversell) keeps the shopper on payment with the error', async () => {
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockRejectedValue(new ApiError(409, 'conflict', 'insufficient inventory'));
    await s.placeOrder();
    expect(s.step).toBe('payment');
    expect(s.error).toBe('insufficient inventory');
    expect(localStorage.getItem(CART_ID_KEY)).toBe('c1');
  });

  it('payment intent failure is retryable on the payment step', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockRejectedValueOnce(new ApiError(502, 'http_502', 'bad gateway'));
    await s.placeOrder();
    expect(s.step).toBe('payment');
    expect(s.error).toBe('bad gateway');
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    await s.startPayment();
    expect(s.clientSecret).toBe('pi_secret');
    expect(api.checkout).toHaveBeenCalledOnce();
  });

  it('placed but unpaid order is remembered across reloads (cart id + number) until paid', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    await s.placeOrder();
    expect(JSON.parse(localStorage.getItem(PENDING_ORDER_KEY)!)).toEqual({ cartId: 'c1', number: 1001 });

    // reload: a fresh store still knows where the order is
    setActivePinia(createPinia());
    const after = useCheckoutStore();
    expect(after.pendingOrder).toEqual({ cartId: 'c1', number: 1001 });
    after.markOrderSettled('other-cart');
    expect(after.pendingOrder).not.toBeNull();
    after.markOrderSettled('c1');
    expect(after.pendingOrder).toBeNull();
    expect(localStorage.getItem(PENDING_ORDER_KEY)).toBeNull();
  });

  it('"Pay later" keeps the pending order; paying in checkout clears it', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    await s.placeOrder();
    s.completePayment('pending');
    expect(s.pendingOrder?.cartId).toBe('c1');
    s.$reset();
    s.pendingOrder = { cartId: 'c1', number: 1001 };
    s.state = { ...s.state, step: 'payment', order_id: 'o1', shipping_selected: true, email: 'a@b.co', shipping_address: address };
    s.orderCartId = 'c1';
    s.completePayment('paid');
    expect(s.pendingOrder).toBeNull();
    expect(localStorage.getItem(PENDING_ORDER_KEY)).toBeNull();
  });

  it('editing the cart mid-checkout dispatches cart_changed: back to cart, rate dropped, contact kept', async () => {
    const s = await atShipping();
    await s.selectRate('r1');
    expect(s.step).toBe('payment');
    api.cartLineSet.mockResolvedValue(cart(3));
    await useCartStore().setQuantity('v1', 3);
    expect(s.step).toBe('cart');
    expect(s.state.shipping_selected).toBe(false);
    expect(s.state.shipping_rate_id).toBeNull();
    expect(s.state.email).toBe('ada@example.com');
    expect(s.error).toBeNull();
    s.begin(); // back on /checkout: contact is prefilled, rates are quoted again
    expect(s.step).toBe('contact');
  });

  it('cart edits outside checkout or after an order are not checkout events', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart());
    await useCartStore().load();
    const s = useCheckoutStore();
    api.cartLineSet.mockResolvedValue(cart(2));
    await useCartStore().setQuantity('v1', 2);
    expect([s.step, s.error]).toEqual(['cart', null]);

    const placed = await atShipping();
    await placed.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001 });
    await placed.placeOrder();
    expect(placed.step).toBe('done');
    api.cartDetail.mockResolvedValue(cart());
    localStorage.setItem(CART_ID_KEY, 'c2');
    await useCartStore().load();
    await useCartStore().setQuantity('v1', 2);
    expect([placed.step, placed.error]).toEqual(['done', null]);
  });

  it('a failed cart edit is not a change', async () => {
    const s = await atShipping();
    await s.selectRate('r1');
    api.cartLineSet.mockRejectedValue(new ApiError(409, 'conflict', 'only 1 available'));
    await useCartStore().setQuantity('v1', 3).catch(() => undefined);
    expect(s.step).toBe('payment');
  });

  it('a discount code on the review step keeps the review while the chosen rate still quotes', async () => {
    const s = await atShipping();
    await s.selectRate('r1');
    api.cartDiscountApply.mockResolvedValue({ ...cart(), shipping_rate: rates[0] });
    await useCartStore().applyDiscount('WELCOME10');
    expect(s.step).toBe('payment');
    // …but if the discount moved the cart out of the rate's price band, shipping is chosen again
    api.cartDiscountApply.mockResolvedValue({ ...cart(), shipping_rate: null });
    await useCartStore().applyDiscount('BIG50');
    expect(s.step).toBe('cart');
  });

  it('gift cards covering the whole order → paid, no PaymentIntent', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    const s = await atShipping();
    await s.selectRate('r1');
    api.checkout.mockResolvedValue({ id: 'o1', number: 1001, financial_status: 'paid' });
    await s.placeOrder();
    expect(api.paymentIntent).not.toHaveBeenCalled();
    expect([s.step, s.state.payment, s.pendingOrder]).toEqual(['done', 'paid', null]);
  });
});

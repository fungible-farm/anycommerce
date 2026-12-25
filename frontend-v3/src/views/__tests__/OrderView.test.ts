import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const api = vi.hoisted(() => ({ cartOrder: vi.fn(), paymentIntent: vi.fn() }));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));

import OrderView from '@/views/OrderView.vue';
import { useCheckoutStore, PENDING_ORDER_KEY } from '@/stores/checkout';

const usd = (amount_minor: number) => ({ amount_minor, currency: 'USD' });
const order = (financial_status = 'pending', paid = 0) => ({
  id: 'o1', number: 1001, email: 'a@b.co', currency: 'USD', status: 'open', financial_status,
  fulfillment_status: 'unfulfilled', subtotal: usd(2000), shipping: usd(500), tax: usd(0), discount: usd(0),
  total: usd(2500), paid: usd(paid), shipping_address: null, lines: [], created_at: '',
});
const StripePayment = {
  name: 'StripePayment',
  props: ['clientSecret', 'returnUrl'],
  emits: ['paid', 'later'],
  template: '<div data-testid="stripe" />',
};
const PayPalPayment = { name: 'PayPalPayment', props: ['orderId', 'cartId', 'currency'], emits: ['paid'], template: '<div />' };
const render = () =>
  mount(OrderView, { props: { cartId: 'c1' }, global: { stubs: { RouterLink: true, StripePayment, PayPalPayment } } });

describe('OrderView: resume payment for a placed order', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('pending order + Stripe → "Pay now" creates an intent and mounts the Payment Element', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ cartId: 'c1', number: 1001 }));
    api.cartOrder.mockResolvedValue(order());
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    const w = render();
    await flushPromises();
    await w.get('[data-testid="pay-order"]').trigger('click');
    await flushPromises();
    expect(api.paymentIntent).toHaveBeenCalledWith('o1', 'c1');
    const sp = w.getComponent(StripePayment);
    expect(sp.props('clientSecret')).toBe('pi_secret');

    // paid → order reloaded, pending marker cleared
    api.cartOrder.mockResolvedValue(order('paid', 2500));
    sp.vm.$emit('paid');
    await flushPromises();
    expect(api.cartOrder).toHaveBeenCalledTimes(2);
    expect(w.get('[data-testid="payment-status"]').text()).toBe('Paid');
    expect(w.find('[data-testid="pay-order"]').exists()).toBe(false);
    expect(useCheckoutStore().pendingOrder).toBeNull();
  });

  it('PayPal alone → "Pay now" offers PayPal; "Pay later" puts the button back', async () => {
    vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'cid');
    api.cartOrder.mockResolvedValue(order());
    const w = render();
    await flushPromises();
    await w.get('[data-testid="pay-order"]').trigger('click');
    await flushPromises();
    expect(api.paymentIntent).not.toHaveBeenCalled();
    expect(w.getComponent(PayPalPayment).props()).toEqual({ orderId: 'o1', cartId: 'c1', currency: 'USD' });
    await w.get('.payment-options button.link').trigger('click');
    await w.get('[data-testid="pay-order"]').trigger('click');
    await flushPromises();
    w.getComponent(PayPalPayment).vm.$emit('paid'); // PayPal may still be reviewing it
    await flushPromises();
    expect(w.get('[data-testid="payment-status"]').text()).toBe('Payment processing');
    expect(w.find('[data-testid="pay-order"]').exists()).toBe(false);
  });

  it('a failing card form does not take PayPal away', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'cid');
    api.cartOrder.mockResolvedValue(order());
    api.paymentIntent.mockRejectedValue(new Error('bad gateway'));
    const w = render();
    await flushPromises();
    await w.get('[data-testid="pay-order"]').trigger('click');
    await flushPromises();
    expect(w.findComponent(PayPalPayment).exists()).toBe(true);
    expect(w.findComponent(StripePayment).exists()).toBe(false);
  });

  it('without Stripe or PayPal there is no pay button (payment is collected offline)', async () => {
    api.cartOrder.mockResolvedValue(order());
    const w = render();
    await flushPromises();
    expect(w.find('[data-testid="pay-order"]').exists()).toBe(false);
    expect(w.get('[data-testid="payment-status"]').text()).toBe('Payment pending');
  });

  it('a settled order clears the pending-order marker', async () => {
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ cartId: 'c1', number: 1001 }));
    api.cartOrder.mockResolvedValue(order('paid', 2500));
    render();
    await flushPromises();
    expect(useCheckoutStore().pendingOrder).toBeNull();
  });

  it('a gift-card part-paid order keeps the awaiting-payment marker and offers "Pay now" for the rest', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ cartId: 'c1', number: 1001 }));
    api.cartOrder.mockResolvedValue(order('partially_paid', 2000));
    api.paymentIntent.mockResolvedValue({ client_secret: 'pi_secret' });
    const w = render();
    await flushPromises();
    expect(useCheckoutStore().pendingOrder).toEqual({ cartId: 'c1', number: 1001 });
    expect(w.get('[data-testid="payment-status"]').text()).toBe('Partially paid');
    expect(w.get('[data-testid="order-due"]').text()).toBe('$5.00');
    const btn = w.get('[data-testid="pay-order"]');
    expect(btn.text()).toBe('Pay $5.00 now');
    await btn.trigger('click');
    await flushPromises();
    expect(api.paymentIntent).toHaveBeenCalledWith('o1', 'c1');
  });

  it('a cancelled order clears the marker and offers no payment', async () => {
    vi.stubEnv('VITE_STRIPE_PUBLISHABLE_KEY', 'pk_test_123');
    localStorage.setItem(PENDING_ORDER_KEY, JSON.stringify({ cartId: 'c1', number: 1001 }));
    api.cartOrder.mockResolvedValue({ ...order('partially_paid', 2000), status: 'cancelled' });
    const w = render();
    await flushPromises();
    expect(useCheckoutStore().pendingOrder).toBeNull();
    expect(w.find('[data-testid="pay-order"]').exists()).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const api = vi.hoisted(() => ({ paypalOrder: vi.fn(), paypalCapture: vi.fn() }));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));
const loadCoreSdkScript = vi.hoisted(() => vi.fn());
vi.mock('@paypal/paypal-js/sdk-v6', () => ({ loadCoreSdkScript }));

import { ApiError } from '@/api';
import PaymentOptions from '@/components/Checkout/PaymentOptions.vue';
import PayPalPayment from '@/components/Checkout/PayPalPayment.vue';

type Callbacks = { onApprove: (d: { orderId: string }) => Promise<void>; onCancel: () => void; onError: (e: unknown) => void };
/** A PayPal SDK whose window the test drives through the callbacks. */
function sdk(eligible = true) {
  const session = { start: vi.fn((_mode: unknown, order: Promise<unknown>) => order.then(() => undefined)), destroy: vi.fn() };
  let cb!: Callbacks;
  const createInstance = vi.fn().mockResolvedValue({
    findEligibleMethods: vi.fn().mockResolvedValue({ isEligible: () => eligible }),
    createPayPalOneTimePaymentSession: (o: Callbacks) => ((cb = o), session),
  });
  loadCoreSdkScript.mockResolvedValue({ createInstance });
  return { session, createInstance, cb: () => cb };
}
const render = async () => {
  const w = mount(PayPalPayment, { props: { orderId: 'o1', cartId: 'c1', currency: 'AUD' } });
  await flushPromises();
  return w;
};
const click = async (w: Awaited<ReturnType<typeof render>>) => {
  await w.get('paypal-button').trigger('click');
  await flushPromises();
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.stubEnv('VITE_PAYPAL_CLIENT_ID', 'cid');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  api.paypalOrder.mockResolvedValue({ paypal_order_id: 'PP1', amount_minor: 2000, currency: 'AUD' });
});

describe('PayPalPayment', () => {
  it('click → backend order → approval → backend capture → paid', async () => {
    const s = sdk();
    const w = await render();
    expect(loadCoreSdkScript).toHaveBeenCalledWith({ environment: 'sandbox' });
    expect(s.createInstance.mock.calls[0]![0]).toMatchObject({ clientId: 'cid' });
    await click(w);
    expect(api.paypalOrder).toHaveBeenCalledWith('o1', 'c1');
    await expect(s.session.start.mock.calls[0]![1]).resolves.toEqual({ orderId: 'PP1' });
    await click(w); // PayPal's window is open: no second order
    expect(api.paypalOrder).toHaveBeenCalledOnce();

    api.paypalCapture.mockResolvedValue({ status: 'succeeded', code: null });
    await s.cb().onApprove({ orderId: 'PP1' });
    expect(api.paypalCapture).toHaveBeenCalledWith('PP1', 'o1', 'c1');
    expect(w.emitted('paid')).toHaveLength(1);
    w.unmount();
    expect(s.session.destroy).toHaveBeenCalled();
  });

  it('uses the real PayPal only when told so', async () => {
    vi.stubEnv('VITE_PAYPAL_ENV', 'live');
    sdk();
    await render();
    expect(loadCoreSdkScript).toHaveBeenCalledWith({ environment: 'production' });
  });

  it('declined: not paid, says nothing was charged, and can be tried again', async () => {
    const s = sdk();
    const w = await render();
    await click(w);
    api.paypalCapture.mockResolvedValue({ status: 'declined', code: 'INSTRUMENT_DECLINED' });
    await s.cb().onApprove({ orderId: 'PP1' });
    await flushPromises();
    expect(w.emitted('paid')).toBeUndefined();
    expect(w.get('[role="alert"]').text()).toContain('nothing was charged');
    await click(w);
    expect(api.paypalOrder).toHaveBeenCalledTimes(2);
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });

  it('a capture with no clear answer never claims that nothing was charged', async () => {
    const s = sdk();
    const w = await render();
    await click(w);
    api.paypalCapture.mockRejectedValue(new ApiError(500, 'internal', 'internal error'));
    await s.cb().onApprove({ orderId: 'PP1' });
    await flushPromises();
    expect(w.emitted('paid')).toBeUndefined();
    expect(w.get('[role="alert"]').text()).toContain('before paying again');
  });

  it('cancel frees the button; an order the backend refuses shows why, once', async () => {
    const s = sdk();
    const w = await render();
    await click(w);
    s.cb().onCancel();
    api.paypalOrder.mockRejectedValue(new ApiError(409, 'conflict', 'order not payable'));
    await click(w);
    s.cb().onError(new Error('order promise rejected'));
    await flushPromises();
    expect(w.findAll('[role="alert"]').map((e) => e.text())).toEqual(['order not payable']);
  });

  it('not eligible or not loading → a note instead of a dead button', async () => {
    sdk(false);
    let w = await render();
    expect(w.find('paypal-button').exists()).toBe(false);
    expect(w.find('[data-testid="paypal-unavailable"]').exists()).toBe(true);
    loadCoreSdkScript.mockRejectedValue(new Error('blocked'));
    w = await render();
    expect(w.find('[data-testid="paypal-unavailable"]').exists()).toBe(true);
  });
});

describe('PaymentOptions', () => {
  const stubs = { StripePayment: true, PayPalPayment: true };
  const options = (clientSecret: string | null) =>
    mount(PaymentOptions, { props: { orderId: 'o1', cartId: 'c1', currency: 'AUD', clientSecret, returnUrl: '/' }, global: { stubs } });

  it('shows the providers that are set up', async () => {
    let w = options('pi_secret');
    expect(w.find('pay-pal-payment-stub').exists() && w.find('stripe-payment-stub').exists()).toBe(true);
    expect(w.text()).toContain('or pay by card');
    w = options(null);
    expect(w.find('stripe-payment-stub').exists()).toBe(false);
    await w.get('button').trigger('click'); // PayPal alone still offers "Pay later"
    expect(w.emitted('later')).toHaveLength(1);
    vi.stubEnv('VITE_PAYPAL_CLIENT_ID', '');
    w = options('pi_secret');
    expect(w.find('pay-pal-payment-stub').exists()).toBe(false);
    expect(w.text()).not.toContain('or pay by card');
  });
});

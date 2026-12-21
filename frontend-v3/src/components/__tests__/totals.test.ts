// Discounts and gift cards on screen: Subtotal − Discount + Shipping + Tax = Total; Total − Gift cards = Due.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const api = vi.hoisted(() => ({
  cartOrder: vi.fn(),
  cartDetail: vi.fn(),
  cartDiscountApply: vi.fn(),
  cartDiscountRemove: vi.fn(),
  cartGiftCardApply: vi.fn(),
  cartGiftCardRemove: vi.fn(),
}));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));

import { ApiError } from '@/api';
import CartTotals from '@/components/Cart/CartTotals.vue';
import PromoCodes from '@/components/Cart/PromoCodes.vue';
import OrderView from '@/views/OrderView.vue';
import { useCartStore, CART_ID_KEY } from '@/stores/cart';
import type { Cart } from '@/types';

const usd = (amount_minor: number) => ({ amount_minor, currency: 'USD' });
const text = (w: ReturnType<typeof mount>, id: string) => w.get(`[data-testid="${id}"]`).text();

const cart = (over: Partial<Cart> = {}): Cart => ({
  id: 'c1', currency: 'USD', lines: [], item_count: 1,
  totals: {
    subtotal: usd(5000), discount: usd(500), shipping: usd(500), tax: usd(281), total: usd(5281),
    gift_cards: usd(2000), due: usd(3281),
  },
  discount_codes: [{ code: 'WELCOME10', kind: 'percentage', amount: usd(500), applicable: true, message: null }],
  gift_cards: [{ id: 'g1', last4: 'WXYZ', balance: usd(2000), amount: usd(2000), message: null }],
  ...over,
});

describe('totals show discounts and gift cards', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('CartTotals: discount, gift cards and amount due rows', () => {
    const w = mount(CartTotals, { props: { cart: cart() } });
    expect(text(w, 'cart-discount')).toBe('−$5.00');
    expect(w.text()).toContain('WELCOME10');
    expect(text(w, 'cart-total')).toBe('$52.81');
    expect(text(w, 'cart-gift-cards')).toBe('−$20.00');
    expect(text(w, 'cart-due')).toBe('$32.81');
  });

  it('CartTotals: no promo rows when nothing applies (older API without gift_cards/due too)', () => {
    const plain = cart({ discount_codes: [], gift_cards: [] });
    plain.totals = { subtotal: usd(5000), discount: usd(0), shipping: usd(0), tax: usd(0), total: usd(5000) };
    const w = mount(CartTotals, { props: { cart: plain } });
    expect(w.find('[data-testid="cart-discount"]').exists()).toBe(false);
    expect(w.find('[data-testid="cart-gift-cards"]').exists()).toBe(false);
    expect(w.find('[data-testid="cart-due"]').exists()).toBe(false);
  });

  it('OrderView: discount, paid (gift card) and due', async () => {
    api.cartOrder.mockResolvedValue({
      id: 'o1', number: 1001, email: 'a@b.co', currency: 'USD', status: 'open', financial_status: 'partially_paid',
      fulfillment_status: 'unfulfilled', subtotal: usd(5000), discount: usd(500), shipping: usd(500), tax: usd(281),
      total: usd(5281), paid: usd(2000), shipping_address: null, lines: [], created_at: '',
    });
    const w = mount(OrderView, { props: { cartId: 'c1' }, global: { stubs: { RouterLink: true } } });
    await flushPromises();
    expect(text(w, 'order-discount')).toBe('−$5.00');
    expect(text(w, 'order-total')).toBe('$52.81');
    expect(text(w, 'order-paid')).toBe('−$20.00');
    expect(text(w, 'order-due')).toBe('$32.81');
  });

  it('PromoCodes: apply/remove a discount code and a gift card through the cart store', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart({ discount_codes: [], gift_cards: [] }));
    await useCartStore().load();
    const w = mount(PromoCodes);

    api.cartDiscountApply.mockRejectedValueOnce(new ApiError(422, 'invalid', 'discount code not found'));
    await w.get('[data-testid="discount-input"]').setValue('nope');
    await w.get('[data-testid="discount-form"]').trigger('submit');
    await flushPromises();
    expect(text(w, 'discount-error')).toBe('discount code not found');

    api.cartDiscountApply.mockResolvedValue(cart({ gift_cards: [] }));
    await w.get('[data-testid="discount-input"]').setValue(' welcome10 ');
    await w.get('[data-testid="discount-form"]').trigger('submit');
    await flushPromises();
    expect(api.cartDiscountApply).toHaveBeenLastCalledWith('c1', 'welcome10');
    expect(w.find('[data-testid="discount-error"]').exists()).toBe(false);
    expect(text(w, 'applied-discount')).toContain('WELCOME10');

    api.cartGiftCardApply.mockResolvedValue(cart());
    await w.get('[data-testid="gift-card-input"]').setValue('ABCD-EFGH-IJKL-WXYZ');
    await w.get('[data-testid="gift-card-form"]').trigger('submit');
    await flushPromises();
    expect(api.cartGiftCardApply).toHaveBeenCalledWith('c1', 'ABCD-EFGH-IJKL-WXYZ');
    expect(text(w, 'applied-gift-card')).toContain('•••• WXYZ');

    api.cartGiftCardRemove.mockResolvedValue(cart({ gift_cards: [] }));
    await w.get('[data-testid="applied-gift-card"] button').trigger('click');
    await flushPromises();
    api.cartDiscountRemove.mockResolvedValue(cart({ discount_codes: [], gift_cards: [] }));
    await w.get('[data-testid="applied-discount"] button').trigger('click');
    await flushPromises();
    expect(api.cartGiftCardRemove).toHaveBeenCalledWith('c1', 'g1');
    expect(api.cartDiscountRemove).toHaveBeenCalledWith('c1', 'WELCOME10');
    expect(w.find('[data-testid="applied-discount"]').exists()).toBe(false);
  });

  it('a code that no longer applies shows why', () => {
    const c = cart({
      discount_codes: [{ code: 'BIG50', kind: 'fixed', amount: usd(0), applicable: false, message: 'subtotal below $100.00' }],
    });
    c.totals.discount = usd(0);
    setActivePinia(createPinia());
    useCartStore().cart = c;
    const w = mount(PromoCodes);
    expect(text(w, 'applied-discount')).toContain('subtotal below $100.00');
  });
});

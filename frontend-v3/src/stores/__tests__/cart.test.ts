import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { ApiError } from '@/api';

const api = vi.hoisted(() => ({
  cartCreate: vi.fn(),
  cartDetail: vi.fn(),
  cartItemAppend: vi.fn(),
}));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));

import { useCartStore, CART_ID_KEY } from '@/stores/cart';

const money = (amount_minor: number) => ({ amount_minor, currency: 'USD' });
const cart = (id: string, n = 0) => ({
  id,
  lines: [],
  item_count: n,
  currency: 'USD',
  totals: { subtotal: money(0), discount: money(0), shipping: money(0), tax: money(0), total: money(0) },
});

describe('cart store', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('addLine creates a cart on first use and persists its id', async () => {
    api.cartCreate.mockResolvedValue(cart('c1'));
    api.cartItemAppend.mockResolvedValue(cart('c1', 2));
    const s = useCartStore();
    await s.addLine('v1', 2);
    expect(api.cartCreate).toHaveBeenCalledOnce();
    expect(api.cartItemAppend).toHaveBeenCalledWith('c1', 'v1', 2);
    expect(localStorage.getItem(CART_ID_KEY)).toBe('c1');
    expect(s.itemCount).toBe(2);
  });

  it('reuses an existing cart', async () => {
    localStorage.setItem(CART_ID_KEY, 'c9');
    api.cartDetail.mockResolvedValue(cart('c9'));
    api.cartItemAppend.mockResolvedValue(cart('c9', 1));
    const s = useCartStore();
    await s.load();
    await s.addLine('v1', 1);
    expect(api.cartCreate).not.toHaveBeenCalled();
    expect(api.cartItemAppend).toHaveBeenCalledWith('c9', 'v1', 1);
  });

  it('load restores the cart from localStorage', async () => {
    localStorage.setItem(CART_ID_KEY, 'c9');
    api.cartDetail.mockResolvedValue(cart('c9', 3));
    const s = useCartStore();
    await s.load();
    expect(api.cartDetail).toHaveBeenCalledWith('c9');
    expect(s.itemCount).toBe(3);
  });

  it('load forgets a cart the server no longer knows', async () => {
    localStorage.setItem(CART_ID_KEY, 'gone');
    api.cartDetail.mockRejectedValue(new ApiError(404, 'not_found', 'not found'));
    const s = useCartStore();
    await s.load();
    expect(s.cart).toBeNull();
    expect(localStorage.getItem(CART_ID_KEY)).toBeNull();
  });

  it('load without a stored id does not hit the API', async () => {
    await useCartStore().load();
    expect(api.cartDetail).not.toHaveBeenCalled();
  });
});

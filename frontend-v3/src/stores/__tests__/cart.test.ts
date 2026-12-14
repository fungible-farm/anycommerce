import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { ApiError } from '@/api';

const api = vi.hoisted(() => ({
  cartCreate: vi.fn(),
  cartDetail: vi.fn(),
  cartItemAppend: vi.fn(),
  cartLineSet: vi.fn(),
}));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));

import { useCartStore, CART_ID_KEY } from '@/stores/cart';
import { CoreError } from '@/lib/core';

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

  it('addLine rejects invalid quantities in the wasm core without calling the API', async () => {
    const s = useCartStore();
    await expect(s.addLine('v1', 0)).rejects.toBeInstanceOf(CoreError);
    await expect(s.addLine('v1', 1.5)).rejects.toThrow('whole number');
    await expect(s.addLine('v1', 3, 2)).rejects.toThrow('Only 2 available');
    expect(api.cartCreate).not.toHaveBeenCalled();
    expect(api.cartItemAppend).not.toHaveBeenCalled();
    expect(s.error).toBe('Only 2 available');
  });

  it('addLine counts units already in the cart against stock', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue({ ...cart('c1', 2), lines: [{ variant_id: 'v1', quantity: 2 }] });
    const s = useCartStore();
    await s.load();
    await expect(s.addLine('v1', 1, 2)).rejects.toThrow('Only 2 available');
    expect(api.cartItemAppend).not.toHaveBeenCalled();
  });

  it('setQuantity → PATCH line (0 removes) after wasm validation', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart('c1', 2));
    api.cartLineSet.mockResolvedValue(cart('c1', 0));
    const s = useCartStore();
    await s.load();
    await s.setQuantity('v1', 0);
    expect(api.cartLineSet).toHaveBeenCalledWith('c1', 'v1', 0);
    await expect(s.setQuantity('v1', -1)).rejects.toBeInstanceOf(CoreError);
    expect(api.cartLineSet).toHaveBeenCalledOnce();
  });

  it('forget drops the cart (after checkout)', async () => {
    localStorage.setItem(CART_ID_KEY, 'c1');
    api.cartDetail.mockResolvedValue(cart('c1', 2));
    const s = useCartStore();
    await s.load();
    s.forget();
    expect(s.cart).toBeNull();
    expect(localStorage.getItem(CART_ID_KEY)).toBeNull();
  });
});

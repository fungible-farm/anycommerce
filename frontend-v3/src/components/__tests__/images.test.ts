import { describe, it, expect, vi, beforeEach } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { setActivePinia, createPinia } from 'pinia';

const api = vi.hoisted(() => ({ productGet: vi.fn() }));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));
vi.mock('vue-router', async (orig) => ({ ...(await orig<typeof import('vue-router')>()), useRouter: () => ({ push: vi.fn() }) }));

import ProductCard from '@/components/Product/ProductCard.vue';
import ProductView from '@/views/ProductView.vue';
import type { Product } from '@/types';

const image = (n: number, alt = '') => ({
  id: `m${n}`, url: `/media/${n}.png`, thumbnail_url: `/media/${n}-t.png`, alt, width: 672, height: 432,
});
const product = (media: ReturnType<typeof image>[]) => ({
  id: 'p1', handle: 'print', title: 'Pure (print)', description: '', status: 'active', vendor: '', product_type: '',
  tags: [], options: [], created_at: '', updated_at: '', media,
  variants: [{ id: 'v1', title: 'Default', price: { amount_minor: 1000, currency: 'AUD' }, available: null }],
}) as unknown as Product;
const stubs = { RouterLink: { template: '<a><slot /></a>' } };

describe('product images', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('card shows the first image as a thumbnail; the title is the fallback alt text', () => {
    const img = mount(ProductCard, { props: { product: product([image(1), image(2)]) }, global: { stubs } }).get('img');
    expect(img.attributes()).toMatchObject({ src: '/media/1-t.png', alt: 'Pure (print)' });
  });

  it('card without images shows none', () => {
    expect(mount(ProductCard, { props: { product: product([]) }, global: { stubs } }).find('img').exists()).toBe(false);
  });

  it('product page shows every image full size, in order', async () => {
    api.productGet.mockResolvedValue(product([image(1, 'Strip'), image(2)]));
    const w = mount(ProductView, { props: { handle: 'print' }, global: { stubs } });
    await flushPromises();
    const imgs = w.findAll('[data-testid="product-image"]').map((i) => [i.attributes('src'), i.attributes('alt')]);
    expect(imgs).toEqual([['/media/1.png', 'Strip'], ['/media/2.png', 'Pure (print)']]);
  });
});

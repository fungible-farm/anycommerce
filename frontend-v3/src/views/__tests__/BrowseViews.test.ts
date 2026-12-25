import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { reactive } from 'vue';
import { setActivePinia, createPinia } from 'pinia';

const api = vi.hoisted(() => ({ categoryList: vi.fn(), collectionGet: vi.fn(), publicSearch: vi.fn() }));
vi.mock('@/api', async (orig) => ({ ...(await orig<typeof import('@/api')>()), api }));
const route = reactive({ query: {} as Record<string, string> });
vi.mock('vue-router', async (orig) => ({ ...(await orig<typeof import('vue-router')>()), useRoute: () => route }));

import ContactForm from '@/components/Checkout/ContactForm.vue';
import { loadFailed, recoverFromMissingChunk } from '@/lib/page';
import HomeView from '@/views/HomeView.vue';
import SearchView from '@/views/SearchView.vue';

const product = (n: number) => ({
  id: `p${n}`, handle: `p${n}`, title: `Product ${n}`, options: [],
  media: [{ id: `m${n}`, url: `/${n}.png`, thumbnail_url: `/${n}-t.png`, alt: '' }],
  variants: [{ id: `v${n}`, price: { amount_minor: 1000, currency: 'AUD' } }],
});
const stubs = { RouterLink: { template: '<a><slot /></a>' } };
const collection = (handle: string) => ({ id: handle, handle, title: handle });

enableAutoUnmount(afterEach); // they share one reactive route
beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  route.query = {};
});

describe('home', () => {
  it('shows a few products of each collection; one that fails keeps its link', async () => {
    api.categoryList.mockResolvedValue([collection('prints'), collection('shirts')]);
    api.collectionGet.mockImplementation(async (h: string) => {
      if (h === 'shirts') throw new Error('down');
      return { ...collection(h), products: [1, 2, 3, 4, 5].map(product) };
    });
    const w = mount(HomeView, { global: { stubs } });
    await flushPromises();
    expect(w.findAll('[data-testid="collection-link"]').map((l) => l.text())).toEqual(['prints', 'shirts']);
    expect(w.findAll('[data-testid="product-card"]')).toHaveLength(4);
    expect(w.find('[data-testid="hero"]').exists()).toBe(false);
    expect(w.find('[role="alert"]').exists()).toBe(false);
  });
});

describe('search', () => {
  const render = async () => {
    const w = mount(SearchView, { global: { stubs } });
    await flushPromises();
    return w;
  };

  it('names the search and counts the results', async () => {
    route.query = { q: ' agile ' };
    api.publicSearch.mockResolvedValue([product(1)]);
    const w = await render();
    expect(api.publicSearch).toHaveBeenCalledWith('agile');
    expect(w.get('h1').text()).toBe('Search: agile');
    expect(w.get('[data-testid="search-count"]').text()).toBe('1 product');
  });

  it('ignores a slow answer to an earlier search', async () => {
    let first!: (v: unknown) => void;
    api.publicSearch.mockReturnValueOnce(new Promise((r) => (first = r))).mockResolvedValueOnce([product(2)]);
    route.query = { q: 'one' };
    const w = await render();
    expect(w.text()).toContain('Searching…');
    route.query = { q: 'two' };
    await flushPromises();
    first([product(1)]);
    await flushPromises();
    expect(w.get('[data-testid="product-card"]').text()).toContain('Product 2');
  });

  it('asks for words instead of showing an empty page', async () => {
    expect((await render()).text()).toContain('search box');
    expect(api.publicSearch).not.toHaveBeenCalled();
  });
});

describe('checkout country', () => {
  const selected = () => (mount(ContactForm).get('#f-country').element as HTMLSelectElement).value;
  it("starts at the shop's country, else US", () => {
    expect(selected()).toBe('US');
    vi.stubEnv('VITE_SHOP_COUNTRY', 'AU');
    expect(selected()).toBe('AU');
  });
});

describe('a page whose code cannot be downloaded', () => {
  it('reloads once, then says so instead of staying empty', () => {
    const kept = new Map<string, string>();
    const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
    const reload = vi.fn();
    recoverFromMissingChunk(reload, storage);
    expect([reload.mock.calls.length, loadFailed.value]).toEqual([1, false]);
    recoverFromMissingChunk(reload, storage);
    expect([reload.mock.calls.length, loadFailed.value]).toEqual([1, true]);
  });
});

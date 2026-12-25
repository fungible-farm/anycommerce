<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ApiError } from '@/api';
import { admin } from '@/api/admin';
import { formatMoney } from '@/lib/core';
import type { Address, Order } from '@/types';

const PAGE = 25;
const signedIn = ref(admin.signedIn());
const login = reactive({ shop: import.meta.env.VITE_SHOP_HANDLE || '', email: '', password: '' });
const orders = ref<Order[]>([]);
const more = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);
const tracking = reactive<Record<string, string>>({});

async function run(work: () => Promise<void>) {
  busy.value = true;
  error.value = null;
  try {
    await work();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      error.value = signedIn.value ? 'Your session ended. Sign in again.' : 'Wrong shop, email or password.';
      admin.forget();
      signedIn.value = false;
      orders.value = [];
    } else {
      error.value = e instanceof Error ? e.message : String(e);
    }
  } finally {
    busy.value = false;
  }
}

const load = (before?: string) =>
  run(async () => {
    const page = await admin.orders(PAGE, before);
    orders.value = before ? [...orders.value, ...page] : page;
    more.value = page.length === PAGE;
  });

const signIn = () =>
  run(async () => {
    await admin.login(login.shop, login.email, login.password);
    login.password = '';
    signedIn.value = true;
  }).then(() => (signedIn.value ? load() : undefined));

const signOut = () =>
  run(() => admin.logout()).finally(() => {
    signedIn.value = false;
    orders.value = [];
  });

const ship = (o: Order) =>
  run(async () => {
    const shipped = await admin.fulfill(o.id, (tracking[o.id] ?? '').trim());
    orders.value = orders.value.map((x) => (x.id === o.id ? shipped : x));
  });

const words = (s: string) => s.replace(/_/g, ' ');
const lines = (a: Address) =>
  [`${a.first_name} ${a.last_name}`, a.company, a.line1, a.line2, `${a.city} ${a.region} ${a.postal_code}`, a.country, a.phone]
    .map((l) => l.trim())
    .filter(Boolean);
const toShip = (o: Order) => o.status === 'open' && o.fulfillment_status !== 'fulfilled';
const paid = (o: Order) => o.financial_status === 'paid';

onMounted(() => {
  if (signedIn.value) void load();
});
</script>

<template>
  <section>
    <h1>Orders desk</h1>
    <p v-if="error" class="error" role="alert">{{ error }}</p>

    <form v-if="!signedIn" class="login" @submit.prevent="signIn">
      <div class="field"><label for="a-shop">Shop</label><input id="a-shop" v-model="login.shop" required autocomplete="organization" /></div>
      <div class="field"><label for="a-email">Email</label><input id="a-email" v-model="login.email" type="email" required autocomplete="username" /></div>
      <div class="field"><label for="a-password">Password</label><input id="a-password" v-model="login.password" type="password" required autocomplete="current-password" /></div>
      <button type="submit" :disabled="busy">Sign in</button>
    </form>

    <template v-else>
      <button type="button" class="quiet" :disabled="busy" @click="load()">Refresh</button>
      <button type="button" class="quiet" :disabled="busy" @click="signOut">Sign out</button>
      <p v-if="!orders.length && !busy && !error">No orders yet.</p>
      <article v-for="o in orders" :key="o.id" class="panel" data-testid="admin-order">
        <div class="head">
          <h2>#{{ o.number }}</h2>
          <span>{{ new Date(o.created_at).toLocaleString() }}</span>
          <span data-testid="admin-status">Payment: <b>{{ words(o.financial_status) }}</b> · Shipping: <b>{{ words(o.fulfillment_status) }}</b><template v-if="o.status !== 'open'"> · <b>{{ o.status }}</b></template></span>
          <span class="price">{{ formatMoney(o.total) }}</span>
        </div>
        <div class="body">
          <ul>
            <li v-for="l in o.lines" :key="l.id">{{ l.quantity }} × {{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template> <small v-if="l.sku" class="note">{{ l.sku }}</small></li>
          </ul>
          <address>
            <template v-if="o.shipping_address"><div v-for="(l, i) in lines(o.shipping_address)" :key="i">{{ l }}</div></template>
            <a :href="`mailto:${o.email}`">{{ o.email }}</a>
          </address>
        </div>
        <form v-if="toShip(o)" class="ship" @submit.prevent="ship(o)">
          <div class="field">
            <label :for="`t-${o.id}`">Tracking number (optional)</label>
            <input :id="`t-${o.id}`" v-model="tracking[o.id]" autocomplete="off" />
          </div>
          <button type="submit" :disabled="busy">{{ paid(o) ? 'Mark shipped' : 'Mark shipped, unpaid' }}</button>
        </form>
      </article>
      <button v-if="more" type="button" class="quiet" :disabled="busy" @click="load(orders[orders.length - 1]!.id)">Older orders</button>
    </template>
  </section>
</template>

<style scoped>
.login { max-width: 24rem; }
.panel { margin: 1rem 0; }
.head { display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; align-items: baseline; }
.head h2 { margin: 0; }
.head .price { margin-left: auto; }
.body { display: grid; grid-template-columns: 1.5fr 1fr; gap: 1rem; margin: 0.75rem 0; }
.body ul { margin: 0; padding-left: 1.2rem; }
address { font-style: normal; }
.ship { display: flex; flex-wrap: wrap; gap: 0 1rem; align-items: end; border-top: var(--border); }
.ship .field { flex: 1 1 14rem; }
.ship button { margin: 0.75rem 0; }
@media (max-width: 640px) { .body { grid-template-columns: 1fr; } }
</style>

<script setup lang="ts">
// Invoices and packing slips, one sheet per order. The browser prints them or saves a PDF.
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { session } from '@/auth/session';
import { formatMoney } from '@/lib/core';
import { addressLines, date } from '@/lib/format';
import { useTask } from '@/lib/task';

const props = defineProps<{ paper: 'invoice' | 'packing-slip' }>();
const route = useRoute();
const { busy, error, run } = useTask();
const orders = ref<Schemas['OrderPage'][]>([]);
const slip = computed(() => props.paper === 'packing-slip');
const ids = [route.query.order].flat().filter((x): x is string => !!x);
void run(async () => {
  orders.value = await Promise.all(ids.map((id) => body(api.GET('/admin/api/v1/orders/{id}', { params: { path: { id } } }))));
});
const print = () => window.print();
/** On a slip: what is still to go, or everything once all has gone. */
const lines = (o: Schemas['OrderPage']) => {
  const left = o.lines.map((l) => ({ ...l, quantity: l.quantity - l.fulfilled_quantity })).filter((l) => l.quantity > 0);
  return slip.value && left.length ? left : o.lines;
};
</script>

<template>
  <main class="mx-auto max-w-3xl p-6 print:max-w-none print:p-0">
    <div class="mb-6 flex items-center gap-3 print:hidden">
      <UButton icon="i-lucide-arrow-left" color="neutral" variant="ghost" @click="$router.back()">Back</UButton>
      <UButton icon="i-lucide-printer" :disabled="busy || !orders.length" @click="print">Print</UButton>
      <UAlert v-if="error" role="alert" color="error" variant="subtle" :title="error" :ui="{ title: 'text-highlighted' }" />
    </div>
    <article v-for="o in orders" :key="o.id" class="mb-10 break-after-page rounded-md border border-default p-8 last:break-after-auto print:m-0 print:border-0 print:p-0" :aria-label="`Order ${o.number}`">
      <header class="mb-8 flex justify-between gap-6">
        <div>
          <h1 class="text-2xl font-semibold text-highlighted">{{ slip ? 'Packing slip' : 'Invoice' }}</h1>
          <p>Order #{{ o.number }}<br>{{ date(o.created_at) }}</p>
        </div>
        <p class="font-semibold text-highlighted">{{ session.me?.shop.name }}</p>
      </header>
      <section v-if="o.shipping_address" class="mb-8">
        <h2 class="font-medium text-highlighted">Ship to</h2>
        <address class="not-italic"><div v-for="(l, i) in addressLines(o.shipping_address)" :key="i">{{ l }}</div></address>
      </section>
      <table class="w-full">
        <thead>
          <tr class="border-b border-accented text-left text-highlighted">
            <th scope="col" class="py-2">Item</th><th scope="col">SKU</th><th scope="col" class="text-right">Quantity</th>
            <template v-if="!slip"><th scope="col" class="text-right">Price</th><th scope="col" class="text-right">Amount</th></template>
          </tr>
        </thead>
        <tbody>
          <tr v-for="l in lines(o)" :key="l.id" class="border-b border-default">
            <td class="py-2">{{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template></td>
            <td>{{ l.sku }}</td><td class="text-right">{{ l.quantity }}</td>
            <template v-if="!slip"><td class="text-right">{{ formatMoney(l.unit_price) }}</td><td class="text-right">{{ formatMoney(l.total) }}</td></template>
          </tr>
        </tbody>
      </table>
      <dl v-if="!slip" class="mt-4 ml-auto w-64">
        <div class="flex justify-between"><dt>Subtotal</dt><dd>{{ formatMoney(o.subtotal) }}</dd></div>
        <div v-if="o.discount.amount_minor" class="flex justify-between"><dt>Discount</dt><dd>-{{ formatMoney(o.discount) }}</dd></div>
        <div class="flex justify-between"><dt>Shipping</dt><dd>{{ formatMoney(o.shipping) }}</dd></div>
        <div class="flex justify-between"><dt>Tax</dt><dd>{{ formatMoney(o.tax) }}</dd></div>
        <div class="flex justify-between font-semibold text-highlighted"><dt>Total</dt><dd>{{ formatMoney(o.total) }}</dd></div>
        <div class="flex justify-between"><dt>Paid</dt><dd>{{ formatMoney(o.paid) }}</dd></div>
        <div v-if="o.refunded.amount_minor" class="flex justify-between"><dt>Refunded</dt><dd>{{ formatMoney(o.refunded) }}</dd></div>
      </dl>
    </article>
  </main>
</template>

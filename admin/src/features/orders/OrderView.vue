<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney, orderActions } from '@/lib/core';
import { addressLines, dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import ContactForm from './ContactForm.vue';
import RefundForm from './RefundForm.vue';
import ShipForm from './ShipForm.vue';
import { timeline } from './timeline';

type OrderPage = Schemas['OrderPage'];
const props = defineProps<{ id: string }>();
const { busy, error, run } = useTask();
const order = ref<OrderPage>();
const done = ref('');
const editing = ref(false);
const cancelling = ref(false);
const reason = ref('');
const note = ref('');

const path = computed(() => ({ path: { id: props.id } }));
const load = () => run(async () => void (order.value = await body(api.GET('/admin/api/v1/orders/{id}', { params: path.value }))));
watch(() => props.id, load, { immediate: true });

/** Every change answers with the whole page. */
const change = (call: () => Promise<{ data?: OrderPage }>, says: string | ((o: OrderPage) => string)) => {
  if (busy.value) return Promise.resolve(); // a second press while the first is on its way
  done.value = '';
  return run(async () => {
    const now = await body(call());
    order.value = now;
    done.value = typeof says === 'string' ? says : says(now);
  });
};
const ship = (b: Schemas['Shipment']) => change(() => api.POST('/admin/api/v1/orders/{id}/fulfillments', { params: path.value, body: b }), 'Shipped. The customer gets an email.');
const refund = (b: Schemas['NewRefund']) =>
  change(
    () => api.POST('/admin/api/v1/orders/{id}/refunds', { params: path.value, body: b }),
    (o) => {
      const r = o.refunds.find((x) => x.id === b.id)!;
      if (r.status === 'succeeded') return `Refunded ${formatMoney(r.amount)}.`;
      if (r.status === 'failed') throw new Error(`Not refunded: ${r.error}`);
      return `The refund of ${formatMoney(r.amount)} is not confirmed yet. It is retried automatically; do not refund again.`;
    },
  );
const patch = (b: Schemas['OrderPatch'], says: string) => change(() => api.PATCH('/admin/api/v1/orders/{id}', { params: path.value, body: b }), says);
const saveContact = async (b: Schemas['OrderPatch']) => {
  await patch(b, 'Saved.');
  if (!error.value) editing.value = false;
};
const addNote = async () => {
  if (!note.value.trim()) return;
  await change(() => api.POST('/admin/api/v1/orders/{id}/notes', { params: path.value, body: { body: note.value } }), 'Note added.');
  if (!error.value) note.value = '';
};
const capture = () => change(() => api.POST('/admin/api/v1/orders/{id}/capture', { params: path.value }), 'Payment captured.');
const resend = (email: Schemas['OrderEmail']) => change(() => api.POST('/admin/api/v1/orders/{id}/emails', { params: path.value, body: { email } }), 'The email is on its way.');
const cancel = () =>
  change(async () => {
    await api.POST('/admin/api/v1/orders/{id}/cancel', { params: path.value, body: { reason: reason.value.trim() } });
    cancelling.value = false;
    return api.GET('/admin/api/v1/orders/{id}', { params: path.value });
  }, 'Order cancelled. Its items are back in stock.');

const may = computed(() => order.value && orderActions(order.value));
const steps = computed(() => (order.value ? timeline(order.value) : []));
const totals = computed(() => {
  const o = order.value!;
  const rows: [string, Schemas['Money']][] = [['Subtotal', o.subtotal]];
  if (o.discount.amount_minor) rows.push(['Discount', { ...o.discount, amount_minor: -o.discount.amount_minor }]);
  rows.push(['Shipping', o.shipping], ['Tax', o.tax], ['Total', o.total], ['Paid', o.paid]);
  if (o.refunded.amount_minor) rows.push(['Refunded', o.refunded]);
  return rows;
});
</script>

<template>
  <PagePanel id="order" :title="order ? `Order #${order.number}` : 'Order'" :error="error">
    <template #actions>
      <template v-if="order">
        <UButton color="neutral" variant="ghost" icon="i-lucide-printer" :to="{ name: 'print', params: { paper: 'invoice' }, query: { order: id } }">Invoice</UButton>
        <UButton color="neutral" variant="ghost" icon="i-lucide-package" :to="{ name: 'print', params: { paper: 'packing-slip' }, query: { order: id } }">Packing slip</UButton>
      </template>
    </template>

    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <template v-if="order">
      <div class="flex flex-wrap items-center gap-2">
        <span data-testid="order-status" class="flex flex-wrap gap-2">
          <StatusBadge v-if="order.status !== 'open'" :status="order.status" />
          <StatusBadge :status="order.financial_status" />
          <StatusBadge :status="order.fulfillment_status" />
        </span>
        <time :datetime="order.created_at">{{ dateTime(order.created_at) }}</time>
      </div>

      <div class="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div class="flex min-w-0 flex-col gap-6">
          <UCard as="section" aria-label="Items">
            <template #header><h2 class="font-semibold text-highlighted">Items</h2></template>
            <ul class="divide-y divide-default">
              <li v-for="l in order.lines" :key="l.id" class="flex justify-between gap-4 py-2">
                <span>
                  {{ l.quantity }} × {{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template>
                  <small v-if="l.sku" class="block">{{ l.sku }}</small>
                  <small v-if="l.fulfilled_quantity" class="block">{{ l.fulfilled_quantity }} of {{ l.quantity }} shipped</small>
                </span>
                <span>{{ formatMoney(l.total) }}</span>
              </li>
            </ul>
            <dl class="mt-3 border-t border-default pt-3">
              <div v-for="[label, amount] in totals" :key="label" class="flex justify-between" :class="{ 'font-semibold text-highlighted': label === 'Total' }">
                <dt>{{ label }}</dt><dd>{{ formatMoney(amount) }}</dd>
              </div>
            </dl>
          </UCard>

          <UCard v-if="!may?.fulfill" as="section" aria-label="Ship">
            <template #header><h2 class="font-semibold text-highlighted">Ship</h2></template>
            <ShipForm :order="order" :busy="busy" @ship="ship" />
          </UCard>

          <UCard as="section" aria-label="Timeline">
            <template #header><h2 class="font-semibold text-highlighted">Timeline</h2></template>
            <form class="mb-6 flex flex-col gap-2" @submit.prevent="addNote">
              <UFormField label="Add a note" help="Only staff see notes." :ui="{ help: 'text-default' }"><UTextarea v-model="note" :rows="2" maxlength="5000" class="w-full" /></UFormField>
              <UButton type="submit" color="neutral" variant="outline" class="self-start" :disabled="busy">Add note</UButton>
            </form>
            <ol class="flex flex-col gap-4">
              <li v-for="(s, i) in steps" :key="i" class="flex gap-3" :class="{ 'rounded-md bg-elevated p-3': s.note }">
                <UIcon :name="s.icon" class="mt-0.5 size-5 shrink-0" />
                <div class="min-w-0">
                  <div class="font-medium text-highlighted">{{ s.title }}</div>
                  <div v-if="s.detail" class="break-words whitespace-pre-line">{{ s.detail }}</div>
                  <time :datetime="s.at" class="text-sm">{{ dateTime(s.at) }}</time>
                </div>
              </li>
            </ol>
          </UCard>
        </div>

        <div class="flex min-w-0 flex-col gap-6">
          <UCard as="section" aria-label="Customer">
            <template #header>
              <div class="flex items-center justify-between">
                <h2 class="font-semibold text-highlighted">Customer</h2>
                <UButton v-if="!editing" size="sm" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="editing = true">Edit</UButton>
              </div>
            </template>
            <ContactForm v-if="editing" :order="order" :busy="busy" @save="saveContact" @close="editing = false" />
            <address v-else class="not-italic">
              <template v-if="order.shipping_address"><div v-for="(l, i) in addressLines(order.shipping_address)" :key="i">{{ l }}</div></template>
              <a class="break-all underline" :href="`mailto:${order.email}`">{{ order.email }}</a>
              <RouterLink v-if="order.customer_id" :to="{ name: 'customer', params: { id: order.customer_id } }" class="mt-2 block text-highlighted underline">Orders and notes of this customer</RouterLink>
            </address>
            <template v-if="order.status !== 'cancelled'" #footer>
              <div class="flex flex-wrap gap-2">
                <UButton size="sm" color="neutral" variant="outline" :disabled="busy" @click="resend('confirmation')">Send confirmation again</UButton>
                <UButton v-if="order.fulfillment_status !== 'unfulfilled'" size="sm" color="neutral" variant="outline" :disabled="busy" @click="resend('shipped')">Send shipping email again</UButton>
              </div>
            </template>
          </UCard>

          <UCard as="section" aria-label="Tags">
            <template #header><h2 class="font-semibold text-highlighted">Tags</h2></template>
            <UInputTags :model-value="order.tags" :disabled="busy" aria-label="Tags" placeholder="Type and press Enter" add-on-blur class="w-full" @update:model-value="(t) => patch({ tags: t as string[] }, 'Tags saved.')" />
          </UCard>

          <UCard v-if="order.capturable && allows('admin')" as="section" aria-label="Capture">
            <p class="mb-3">The card is authorized, but not charged yet.</p>
            <UButton icon="i-lucide-credit-card" :disabled="busy" @click="capture">Capture {{ formatMoney(order.total) }}</UButton>
          </UCard>

          <UCard v-if="order.refundable.total.amount_minor > 0 && allows('admin')" as="section" aria-label="Refund">
            <template #header><h2 class="font-semibold text-highlighted">Refund</h2></template>
            <RefundForm :order="order" :busy="busy" @refund="refund" />
          </UCard>

          <UCard v-if="!may?.cancel && allows('admin')" as="section" aria-label="Cancel order">
            <UButton v-if="!cancelling" color="error" variant="outline" class="text-highlighted" @click="cancelling = true">Cancel order</UButton>
            <form v-else class="flex flex-col gap-3" @submit.prevent="cancel">
              <p>Items go back into stock. Money that was paid is not refunded by this.</p>
              <UFormField label="Reason (the customer can see it)"><UInput v-model="reason" class="w-full" /></UFormField>
              <div class="flex gap-2">
                <UButton type="submit" color="error" variant="outline" class="text-highlighted" :disabled="busy">Cancel this order</UButton>
                <UButton color="neutral" variant="ghost" @click="cancelling = false">Keep it</UButton>
              </div>
            </form>
          </UCard>
        </div>
      </div>
    </template>
  </PagePanel>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney } from '@/lib/core';
import { addressLines, count, date, dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import AddressForm from './AddressForm.vue';
import ProfileForm from './ProfileForm.vue';

const props = defineProps<{ id: string }>();
const PAGE = 50;
const router = useRouter();
const { busy, error, run } = useTask();
const customer = ref<Schemas['CustomerPage']>();
const orders = ref<Schemas['StaffOrder'][]>([]);
const more = ref(false);
/** `profile`, `address` (a new one) or the id of the address being edited. */
const editing = ref('');
const note = ref('');
const done = ref('');
const erasing = ref(false);
const typed = ref('');
const currency = session.me?.shop.currency ?? 'USD';
const path = computed(() => ({ id: props.id }));

const loadOrders = async (before?: string) => {
  const page = await body(api.GET('/admin/api/v1/orders', { params: { query: { customer_id: props.id, limit: PAGE, before } } }));
  orders.value = before ? [...orders.value, ...page] : page;
  more.value = page.length === PAGE;
};
watch(
  path,
  (p) => run(async () => {
    const [c] = await Promise.all([body(api.GET('/admin/api/v1/customers/{id}', { params: { path: p } })), loadOrders()]);
    customer.value = c;
  }),
  { immediate: true },
);
const title = computed(() => {
  const c = customer.value;
  return c ? `${c.first_name} ${c.last_name}`.trim() || c.email : 'Customer';
});

const change = (work: () => Promise<Schemas['CustomerPage']>, said: string) => {
  done.value = '';
  return run(async () => {
    customer.value = await work();
    editing.value = '';
    done.value = said;
  });
};
const patch = (b: Schemas['CustomerPatch'], said: string) => change(() => body(api.PATCH('/admin/api/v1/customers/{id}', { params: { path: path.value }, body: b })), said);
const saveAddress = (b: Schemas['NewAddress'], address_id?: string) =>
  change(
    () => body(address_id
      ? api.PUT('/admin/api/v1/customers/{id}/addresses/{address_id}', { params: { path: { id: props.id, address_id } }, body: b })
      : api.POST('/admin/api/v1/customers/{id}/addresses', { params: { path: path.value }, body: b })),
    'Address saved.',
  );
const removeAddress = (address_id: string) =>
  change(() => body(api.DELETE('/admin/api/v1/customers/{id}/addresses/{address_id}', { params: { path: { id: props.id, address_id } } })), 'Address deleted.');
const addNote = async () => {
  if (!note.value.trim()) return;
  await change(() => body(api.POST('/admin/api/v1/customers/{id}/notes', { params: { path: path.value }, body: { body: note.value } })), 'Note added.');
  if (!error.value) note.value = '';
};
const erase = () =>
  run(async () => {
    await api.DELETE('/admin/api/v1/customers/{id}', { params: { path: path.value } });
    await router.replace({ name: 'customers' });
  });
</script>

<template>
  <PagePanel id="customer" :title="title" :error="error">
    <p role="status" class="text-highlighted empty:hidden">{{ done }}</p>
    <template v-if="customer">
      <dl class="flex flex-wrap gap-x-10 gap-y-3" aria-label="Summary">
        <div><dt>Spent</dt><dd class="text-xl font-semibold text-highlighted" data-testid="spent">{{ formatMoney({ amount_minor: customer.spent_minor, currency }) }}</dd></div>
        <div><dt>Orders</dt><dd class="text-xl font-semibold text-highlighted" data-testid="orders">{{ customer.orders }}</dd></div>
        <div><dt>Customer since</dt><dd class="text-xl font-semibold text-highlighted">{{ date(customer.created_at) }}</dd></div>
      </dl>
      <div class="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div class="flex min-w-0 flex-col gap-6">
          <UCard as="section" aria-label="Orders">
            <template #header><h2 class="font-semibold text-highlighted">Orders</h2></template>
            <p v-if="!orders.length">No orders yet.</p>
            <ul class="divide-y divide-default">
              <li v-for="o in orders" :key="o.id" class="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
                <RouterLink :to="{ name: 'order', params: { id: o.id } }" class="font-medium text-highlighted underline">#{{ o.number }}</RouterLink>
                <span class="grow">{{ date(o.created_at) }}, {{ count(o.lines.reduce((n, l) => n + l.quantity, 0), 'item') }}</span>
                <StatusBadge v-if="o.status !== 'open'" :status="o.status" />
                <StatusBadge :status="o.financial_status" />
                <StatusBadge :status="o.fulfillment_status" />
                <span class="text-highlighted">{{ formatMoney(o.total) }}</span>
              </li>
            </ul>
            <UButton v-if="more" class="mt-3" size="sm" color="neutral" variant="outline" :disabled="busy" @click="run(() => loadOrders(orders[orders.length - 1]!.id))">Older orders</UButton>
          </UCard>
          <UCard as="section" aria-label="Notes">
            <template #header><h2 class="font-semibold text-highlighted">Notes</h2></template>
            <form class="flex flex-col gap-2" @submit.prevent="addNote">
              <UFormField label="Add a note" help="Only staff see notes." :ui="{ help: 'text-default' }"><UTextarea v-model="note" :rows="2" maxlength="5000" class="w-full" /></UFormField>
              <UButton type="submit" color="neutral" variant="outline" class="self-start" :disabled="busy">Add note</UButton>
            </form>
            <ul class="mt-4 flex flex-col gap-3 empty:hidden">
              <li v-for="n in [...customer.notes].reverse()" :key="n.id" class="rounded-md bg-elevated p-3">
                <p class="break-words whitespace-pre-line text-highlighted">{{ n.body }}</p>
                <p class="text-sm">{{ n.author }}, {{ dateTime(n.created_at) }}</p>
              </li>
            </ul>
          </UCard>
        </div>
        <div class="flex min-w-0 flex-col gap-6">
          <UCard as="section" aria-label="Contact">
            <template #header>
              <div class="flex items-center justify-between">
                <h2 class="font-semibold text-highlighted">Contact</h2>
                <UButton v-if="editing !== 'profile'" size="sm" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="editing = 'profile'">Edit</UButton>
              </div>
            </template>
            <ProfileForm v-if="editing === 'profile'" :customer="customer" :busy="busy" @save="patch($event, 'Saved.')" @close="editing = ''" />
            <div v-else class="flex flex-col gap-1">
              <a class="break-all text-highlighted underline" :href="`mailto:${customer.email}`">{{ customer.email }}</a>
              <span v-if="customer.phone">{{ customer.phone }}</span>
              <span>{{ customer.registered ? 'Has an account' : 'No account (guest)' }}</span>
              <span>{{ customer.accepts_marketing ? 'Accepts marketing' : 'No marketing' }}</span>
            </div>
          </UCard>
          <UCard as="section" aria-label="Tags">
            <template #header><h2 class="font-semibold text-highlighted">Tags</h2></template>
            <UInputTags :model-value="customer.tags" :disabled="busy" aria-label="Tags" placeholder="Type and press Enter" add-on-blur class="w-full" @update:model-value="(t) => patch({ tags: t as string[] }, 'Tags saved.')" />
          </UCard>
          <UCard as="section" aria-label="Addresses">
            <template #header>
              <div class="flex items-center justify-between">
                <h2 class="font-semibold text-highlighted">Addresses</h2>
                <UButton v-if="editing !== 'address'" size="sm" color="neutral" variant="ghost" icon="i-lucide-plus" @click="editing = 'address'">Add</UButton>
              </div>
            </template>
            <AddressForm v-if="editing === 'address'" :busy="busy" @save="saveAddress($event)" @close="editing = ''" />
            <p v-else-if="!customer.addresses.length">None saved.</p>
            <ul class="divide-y divide-default">
              <li v-for="a in customer.addresses" :key="a.id" class="py-3">
                <AddressForm v-if="editing === a.id" :saved="a" :busy="busy" @save="saveAddress($event, a.id)" @close="editing = ''" />
                <template v-else>
                  <address class="not-italic"><div v-for="(l, i) in addressLines(a)" :key="i">{{ l }}</div></address>
                  <div class="mt-2 flex items-center gap-2">
                    <UBadge v-if="a.is_default" color="neutral" variant="outline" class="text-highlighted">Default</UBadge>
                    <UButton size="sm" color="neutral" variant="ghost" :aria-label="`Edit ${a.line1}`" @click="editing = a.id">Edit</UButton>
                    <UButton size="sm" color="neutral" variant="ghost" :disabled="busy" :aria-label="`Delete ${a.line1}`" @click="removeAddress(a.id)">Delete</UButton>
                  </div>
                </template>
              </li>
            </ul>
          </UCard>
          <UCard v-if="allows('admin')" as="section" aria-label="Erase personal data">
            <UButton v-if="!erasing" color="error" variant="outline" class="text-highlighted" @click="erasing = true">Erase personal data</UButton>
            <form v-else class="flex flex-col gap-3" @submit.prevent="erase">
              <p>This removes their account, contact details, addresses, notes and carts, and their name, street, email and notes from their orders. Orders keep their items, amounts, country and region.</p>
              <p>It cannot be undone. Backups, emails already sent and the payment provider's records are not changed.</p>
              <UFormField :label="`Type ${customer.email} to confirm`"><UInput v-model="typed" autocomplete="off" class="w-full" /></UFormField>
              <div class="flex gap-2">
                <UButton type="submit" color="error" variant="outline" class="text-highlighted" :disabled="busy || typed.trim() !== customer.email">Erase for good</UButton>
                <UButton color="neutral" variant="ghost" @click="erasing = false">Keep them</UButton>
              </div>
            </form>
          </UCard>
        </div>
      </div>
    </template>
  </PagePanel>
</template>

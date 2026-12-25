<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney } from '@/lib/core';
import { dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import { parseChange } from '../products/prices';
import { cardState } from './giftcard';

const props = defineProps<{ id: string }>();
const { busy, error, run } = useTask();
const card = ref<Schemas['GiftCardDetail']>();
const form = ref({ amount: '', note: '' });
const params = computed(() => ({ params: { path: { id: props.id } } }));
const KIND: Record<string, string> = { redeem: 'Paid for an order', refund: 'Refunded', adjust: 'Changed by staff' };
const reload = async () => void (card.value = await body(api.GET('/admin/api/v1/gift_cards/{id}', params.value)));
watch(() => props.id, () => run(reload), { immediate: true });

const toggle = () => run(async () => { await api.PATCH('/admin/api/v1/gift_cards/{id}', { ...params.value, body: { active: !card.value!.active } }); await reload(); });
const adjust = () =>
  run(async () => {
    const c = parseChange('amount', form.value.amount, card.value!.balance.currency);
    if (c.type === 'percent') return;
    await api.POST('/admin/api/v1/gift_cards/{id}/adjustments', { ...params.value, body: { amount_minor: c.minor, note: form.value.note.trim() } });
    form.value = { amount: '', note: '' };
    await reload();
  });
</script>

<template>
  <PagePanel id="gift-card" :title="card ? `Gift card ending in ${card.last4}` : 'Gift card'" :error="error">
    <template v-if="card" #actions>
      <StatusBadge :status="cardState(card)" />
      <UButton v-if="allows('admin')" color="neutral" variant="outline" :disabled="busy" @click="toggle">{{ card.active ? 'Turn off' : 'Turn on' }}</UButton>
    </template>
    <template v-if="card">
      <p><b class="text-highlighted" data-testid="balance">{{ formatMoney(card.balance) }}</b> of {{ formatMoney(card.initial) }} left. {{ card.note }}</p>
      <UCard v-if="allows('admin')" as="section" aria-label="Change the balance">
        <form class="flex flex-wrap items-end gap-4" @submit.prevent="adjust">
          <UFormField :label="`Add or take off (${card.balance.currency})`" required><UInput v-model="form.amount" required placeholder="-5.00" class="w-40" /></UFormField>
          <UFormField label="Reason" required class="grow"><UInput v-model="form.note" required maxlength="500" class="w-full" /></UFormField>
          <UButton type="submit" :disabled="busy">Change</UButton>
        </form>
      </UCard>
      <UCard as="section" aria-label="History">
        <template #header><h2 class="font-semibold text-highlighted">History</h2></template>
        <ul class="divide-y divide-default">
          <li v-for="t in card.transactions" :key="t.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
            <span>{{ dateTime(t.created_at) }}</span>
            <RouterLink v-if="t.order_id" :to="{ name: 'order', params: { id: t.order_id } }" class="text-highlighted underline">{{ KIND[t.kind] ?? t.kind }}</RouterLink>
            <span v-else>{{ KIND[t.kind] ?? t.kind }}</span>
            <span class="grow">{{ t.note }}</span>
            <span class="text-highlighted">{{ formatMoney(t.amount) }}</span>
          </li>
          <li class="py-2">{{ dateTime(card.created_at) }}: issued with {{ formatMoney(card.initial) }}</li>
        </ul>
      </UCard>
    </template>
  </PagePanel>
</template>

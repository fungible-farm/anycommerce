<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import StatusBadge from '@/components/StatusBadge.vue';
import { formatMoney, parseMoney, problemOf } from '@/lib/core';
import { date } from '@/lib/format';
import { useTask } from '@/lib/task';
import { fromField } from './discount';
import { cardState } from './giftcard';

const { busy, error, run } = useTask();
const cards = ref<Schemas['GiftCard'][]>();
const issued = ref<Schemas['Issued']>();
const form = ref({ amount: '', ends: '', note: '' });
const currency = session.me?.shop.currency ?? 'USD';
const reload = async () => void (cards.value = await body(api.GET('/admin/api/v1/gift_cards')));
const issue = () =>
  run(async () => {
    let initial_minor: number;
    try {
      initial_minor = parseMoney(form.value.amount, currency).amount_minor;
    } catch (e) {
      throw new Error(`Amount: ${problemOf(e)}`, { cause: e });
    }
    issued.value = await body(api.POST('/admin/api/v1/gift_cards', { body: { initial_minor, expires_at: fromField(form.value.ends), note: form.value.note.trim() } }));
    form.value = { amount: '', ends: '', note: '' };
    await reload();
  });
void run(reload);
</script>

<template>
  <PagePanel id="gift-cards" title="Gift cards" :error="error">
    <UAlert v-if="issued" role="status" color="success" variant="subtle" icon="i-lucide-gift" title="Copy the code now. It is not shown again." :ui="{ title: 'text-highlighted', description: 'text-highlighted' }">
      <template #description><code class="text-lg" data-testid="gift-code">{{ issued.code }}</code></template>
    </UAlert>
    <UCard v-if="allows('admin')" as="section" aria-label="Issue a gift card">
      <form class="flex flex-wrap items-end gap-4" @submit.prevent="issue">
        <UFormField :label="`Amount (${currency})`" required><UInput v-model="form.amount" required inputmode="decimal" class="w-32" /></UFormField>
        <UFormField label="Expires (your time)"><UInput v-model="form.ends" type="datetime-local" /></UFormField>
        <UFormField label="Note for staff" class="grow"><UInput v-model="form.note" maxlength="500" class="w-full" /></UFormField>
        <UButton type="submit" icon="i-lucide-plus" :disabled="busy">Issue</UButton>
      </form>
    </UCard>
    <p v-if="cards && !cards.length">No gift cards yet.</p>
    <ul v-if="cards?.length" class="divide-y divide-default" aria-label="Gift cards">
      <li v-for="g in cards" :key="g.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-3">
        <RouterLink :to="{ name: 'gift-card', params: { id: g.id } }" class="font-semibold text-highlighted underline">Ends in {{ g.last4 }}</RouterLink>
        <span>{{ formatMoney(g.balance) }} of {{ formatMoney(g.initial) }} left</span>
        <span class="grow">{{ g.note }}</span>
        <span v-if="g.expires_at">Expires {{ date(g.expires_at) }}</span>
        <StatusBadge :status="cardState(g)" />
      </li>
    </ul>
  </PagePanel>
</template>

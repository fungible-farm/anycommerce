<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import type { Schemas } from '@/api/client';
import { formatMoney, moneyToDecimal, parseMoney } from '@/lib/core';

const props = defineProps<{ order: Schemas['OrderPage']; busy: boolean }>();
const emit = defineEmits<{ refund: [Schemas['NewRefund']] }>();
type Method = Schemas['RefundMethod'];

const room = computed(() => props.order.refundable);
const methods = computed(() =>
  (
    [
      { value: 'original', label: room.value.provider === 'paypal' ? 'Back to PayPal' : 'Back to the card', limit: room.value.original },
      { value: 'gift_card', label: 'Back to the gift card', limit: room.value.gift_card },
      { value: 'manual', label: 'Record only (cash or bank transfer)', limit: room.value.total },
    ] as { value: Method; label: string; limit: Schemas['Money'] }[]
  ).filter((m) => m.limit.amount_minor > 0),
);
const returnable = (l: Schemas['OrderLine']) =>
  l.fulfilled_quantity -
  props.order.refunds.filter((r) => r.status !== 'failed').flatMap((r) => r.restocked).filter((r) => r.line_id === l.id).reduce((n, r) => n + r.quantity, 0);

const form = reactive({ method: 'original' as Method, amount: '', reason: '', restock: {} as Record<string, number> });
const limit = computed(() => methods.value.find((m) => m.value === form.method)?.limit);
watch(
  () => props.order,
  () => {
    form.method = methods.value[0]?.value ?? 'manual';
    form.amount = form.reason = '';
    form.restock = {};
  },
  { immediate: true },
);
// the same form sent twice is one refund; a changed form is another
const id = ref('');
watch(form, () => (id.value = crypto.randomUUID()), { immediate: true, deep: true });

const problem = ref<string>();
watch(form, () => (problem.value = undefined), { deep: true });
function send() {
  let amount: Schemas['Money'];
  try {
    amount = parseMoney(form.amount, props.order.currency);
  } catch (e) {
    problem.value = (e as { message?: string }).message ?? 'Enter an amount';
    return;
  }
  if (amount.amount_minor < 1) problem.value = 'Enter an amount above zero';
  else if (amount.amount_minor > (limit.value?.amount_minor ?? 0)) problem.value = `At most ${formatMoney(limit.value!)} can be refunded this way`;
  if (problem.value) return;
  emit('refund', {
    id: id.value,
    method: form.method,
    amount_minor: amount.amount_minor,
    reason: form.reason.trim(),
    restock: Object.entries(form.restock).filter(([, n]) => n > 0).map(([line_id, quantity]) => ({ line_id, quantity })),
  });
}
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="refund" @submit.prevent="send">
    <UFormField label="Refund to"><USelect v-model="form.method" :items="methods" class="w-full" /></UFormField>
    <UFormField :label="`Amount (${order.currency})`" :error="problem" :hint="limit && `up to ${formatMoney(limit)}`" :ui="{ hint: 'text-default', error: 'text-highlighted' }">
      <div class="flex gap-2">
        <UInput v-model="form.amount" inputmode="decimal" autocomplete="off" class="grow" />
        <UButton v-if="limit" color="neutral" variant="outline" @click="form.amount = moneyToDecimal(limit)">All</UButton>
      </div>
    </UFormField>
    <fieldset v-if="order.lines.some((l) => returnable(l) > 0)" class="flex flex-col gap-2">
      <legend class="mb-1 text-sm font-medium">Put back in stock</legend>
      <div v-for="l in order.lines.filter((l) => returnable(l) > 0)" :key="l.id" class="flex items-center justify-between gap-3">
        <span>{{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template></span>
        <span class="flex shrink-0 items-center gap-2">
          <UInput
            type="number" min="0" :max="returnable(l)" class="w-20" :aria-label="`Quantity of ${l.title} ${l.variant_title} to put back`"
            :model-value="form.restock[l.id] ?? 0" @update:model-value="(v) => (form.restock[l.id] = Number(v))"
          />
          of {{ returnable(l) }}
        </span>
      </div>
    </fieldset>
    <UFormField label="Reason (staff only)"><UInput v-model="form.reason" maxlength="500" class="w-full" /></UFormField>
    <UButton type="submit" color="error" variant="outline" icon="i-lucide-undo-2" class="self-start text-highlighted" :disabled="busy" :loading="busy">Refund</UButton>
  </form>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import type { Schemas } from '@/api/client';

const props = defineProps<{ order: Schemas['OrderPage']; busy: boolean }>();
const emit = defineEmits<{ ship: [Schemas['Shipment']] }>();
const left = (l: Schemas['OrderLine']) => l.quantity - l.fulfilled_quantity;
const form = reactive({ tracking: '', carrier: '', quantity: {} as Record<string, number> });
watch(
  () => props.order,
  (o) => {
    form.quantity = Object.fromEntries(o.lines.map((l) => [l.id, left(l)]));
    form.tracking = form.carrier = '';
  },
  { immediate: true },
);
// the same form sent twice is one shipment; a changed form is another
const id = ref('');
watch(form, () => (id.value = crypto.randomUUID()), { immediate: true, deep: true });

const send = () =>
  emit('ship', {
    id: id.value,
    tracking: form.tracking.trim() || null,
    carrier: form.carrier.trim() || null,
    lines: Object.entries(form.quantity).filter(([, n]) => n > 0).map(([line_id, quantity]) => ({ line_id, quantity })),
  });
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="ship" @submit.prevent="send">
    <ul class="flex flex-col gap-2">
      <li v-for="l in order.lines.filter((l) => left(l) > 0)" :key="l.id" class="flex items-center justify-between gap-3">
        <span>{{ l.title }}<template v-if="l.variant_title"> ({{ l.variant_title }})</template></span>
        <span class="flex shrink-0 items-center gap-2">
          <UInput v-model.number="form.quantity[l.id]" type="number" min="0" :max="left(l)" required class="w-20" :aria-label="`Quantity of ${l.title} ${l.variant_title} to ship`" />
          of {{ left(l) }}
        </span>
      </li>
    </ul>
    <div class="grid gap-3 sm:grid-cols-2">
      <UFormField label="Tracking number (optional)"><UInput v-model="form.tracking" autocomplete="off" maxlength="200" class="w-full" /></UFormField>
      <UFormField label="Carrier (optional)"><UInput v-model="form.carrier" autocomplete="off" maxlength="200" class="w-full" /></UFormField>
    </div>
    <UButton type="submit" icon="i-lucide-truck" class="self-start" :disabled="busy || !Object.values(form.quantity).some((n) => n > 0)">
      {{ order.financial_status === 'paid' ? 'Ship' : 'Ship, unpaid' }}
    </UButton>
  </form>
</template>

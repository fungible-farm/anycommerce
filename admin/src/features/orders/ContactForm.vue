<script setup lang="ts">
import { reactive, ref } from 'vue';
import type { Schemas } from '@/api/client';
import { checkAddress, countries } from '@/lib/core';

const props = defineProps<{ order: Schemas['OrderPage']; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['OrderPatch']]; close: [] }>();
const fixed = props.order.fulfillment_status !== 'unfulfilled'; // the server refuses it too
const email = ref(props.order.email);
const EMPTY = { first_name: '', last_name: '', company: '', line1: '', line2: '', city: '', region: '', postal_code: '', country: '', phone: '' };
const address = reactive({ ...EMPTY, ...props.order.shipping_address });
const problems = ref<Record<string, string>>({});
const FIELDS: [keyof typeof EMPTY, string][] = [
  ['first_name', 'First name'], ['last_name', 'Last name'], ['company', 'Company'], ['line1', 'Address'], ['line2', 'Apartment, suite'],
  ['city', 'City'], ['region', 'State or region'], ['postal_code', 'Postal code'], ['phone', 'Phone'],
];
const lands = countries().map((c) => ({ label: c.name, value: c.code }));

function send() {
  const patch: Schemas['OrderPatch'] = {};
  if (email.value.trim() !== props.order.email) patch.email = email.value.trim();
  if (!fixed && JSON.stringify(address) !== JSON.stringify({ ...EMPTY, ...props.order.shipping_address })) {
    const checked = checkAddress({ ...address });
    problems.value = checked.problems;
    if (!checked.address) return;
    patch.shipping_address = checked.address;
  }
  if (Object.keys(patch).length) emit('save', patch);
  else emit('close');
}
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="contact" @submit.prevent="send">
    <UFormField label="Email"><UInput v-model="email" type="email" required class="w-full" /></UFormField>
    <p v-if="fixed">Something has shipped, so the address can no longer change.</p>
    <template v-else>
      <UFormField v-for="[key, label] in FIELDS" :key="key" :label="label" :error="problems[key]" :ui="{ error: 'text-highlighted' }">
        <UInput v-model="address[key]" autocomplete="off" class="w-full" />
      </UFormField>
      <UFormField label="Country" :error="problems.country" :ui="{ error: 'text-highlighted' }"><USelect v-model="address.country" :items="lands" class="w-full" /></UFormField>
      <p class="text-sm">Shipping and tax are not recalculated.</p>
    </template>
    <div class="flex gap-2">
      <UButton type="submit" :disabled="busy">Save</UButton>
      <UButton color="neutral" variant="ghost" @click="emit('close')">Keep as is</UButton>
    </div>
  </form>
</template>

<script lang="ts">
export const EMPTY = { first_name: '', last_name: '', company: '', line1: '', line2: '', city: '', region: '', postal_code: '', country: '', phone: '' };
</script>

<script setup lang="ts">
// The fields of an address. The form around it checks them with `checkAddress`, the server's own rules.
import { countries } from '@/lib/core';

defineProps<{ problems: Record<string, string> }>();
const address = defineModel<typeof EMPTY>({ required: true });
const FIELDS: [keyof typeof EMPTY, string][] = [
  ['first_name', 'First name'], ['last_name', 'Last name'], ['company', 'Company'], ['line1', 'Address'], ['line2', 'Apartment, suite'],
  ['city', 'City'], ['region', 'State or region'], ['postal_code', 'Postal code'], ['phone', 'Phone'],
];
const lands = countries().map((c) => ({ label: c.name, value: c.code }));
</script>

<template>
  <UFormField v-for="[key, label] in FIELDS" :key="key" :label="label" :error="problems[key]" :ui="{ error: 'text-highlighted' }">
    <UInput v-model="address[key]" autocomplete="off" class="w-full" />
  </UFormField>
  <UFormField label="Country" :error="problems.country" :ui="{ error: 'text-highlighted' }"><USelect v-model="address.country" :items="lands" class="w-full" /></UFormField>
</template>

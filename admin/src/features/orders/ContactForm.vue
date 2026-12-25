<script setup lang="ts">
import { ref } from 'vue';
import type { Schemas } from '@/api/client';
import AddressFields, { EMPTY } from '@/components/AddressFields.vue';
import { checkAddress } from '@/lib/core';

const props = defineProps<{ order: Schemas['OrderPage']; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['OrderPatch']]; close: [] }>();
const fixed = props.order.fulfillment_status !== 'unfulfilled'; // the server refuses it too
const email = ref(props.order.email);
const address = ref({ ...EMPTY, ...props.order.shipping_address });
const problems = ref<Record<string, string>>({});

function send() {
  const patch: Schemas['OrderPatch'] = {};
  if (email.value.trim() !== props.order.email) patch.email = email.value.trim();
  if (!fixed && JSON.stringify(address.value) !== JSON.stringify({ ...EMPTY, ...props.order.shipping_address })) {
    const checked = checkAddress(address.value);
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
      <AddressFields v-model="address" :problems="problems" />
      <p class="text-sm">Shipping and tax are not recalculated.</p>
    </template>
    <div class="flex gap-2">
      <UButton type="submit" :disabled="busy">Save</UButton>
      <UButton color="neutral" variant="ghost" @click="emit('close')">Keep as is</UButton>
    </div>
  </form>
</template>

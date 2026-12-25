<script setup lang="ts">
import { ref } from 'vue';
import type { Schemas } from '@/api/client';
import AddressFields, { EMPTY } from '@/components/AddressFields.vue';
import { checkAddress } from '@/lib/core';

const props = defineProps<{ saved?: Schemas['SavedAddress']; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['NewAddress']]; close: [] }>();
const { id: _id, is_default = false, ...was } = props.saved ?? { id: '' };
const address = ref({ ...EMPTY, ...was });
const makeDefault = ref(is_default);
const problems = ref<Record<string, string>>({});
const send = () => {
  const checked = checkAddress(address.value);
  problems.value = checked.problems;
  if (checked.address) emit('save', { ...checked.address, is_default: makeDefault.value });
};
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="address" @submit.prevent="send">
    <AddressFields v-model="address" :problems="problems" />
    <UCheckbox v-model="makeDefault" label="Default address" :disabled="is_default" />
    <div class="flex gap-2">
      <UButton type="submit" :disabled="busy">Save address</UButton>
      <UButton color="neutral" variant="ghost" @click="emit('close')">Cancel</UButton>
    </div>
  </form>
</template>

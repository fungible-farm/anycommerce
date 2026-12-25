<script setup lang="ts">
import { ref } from 'vue';
import type { Schemas } from '@/api/client';

const props = defineProps<{ customer?: Schemas['CustomerPage']; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['NewCustomer']]; close: [] }>();
const c = props.customer;
const form = ref({ email: c?.email ?? '', first_name: c?.first_name ?? '', last_name: c?.last_name ?? '', phone: c?.phone ?? '', accepts_marketing: c?.accepts_marketing ?? false });
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="profile" @submit.prevent="emit('save', { ...form })">
    <UFormField label="Email" required :help="c?.registered ? 'They sign in with it, so only they can change it.' : undefined" :ui="{ help: 'text-default' }">
      <UInput v-model="form.email" type="email" required :readonly="c?.registered" class="w-full" />
    </UFormField>
    <UFormField label="First name"><UInput v-model="form.first_name" maxlength="200" autocomplete="off" class="w-full" /></UFormField>
    <UFormField label="Last name"><UInput v-model="form.last_name" maxlength="200" autocomplete="off" class="w-full" /></UFormField>
    <UFormField label="Phone"><UInput v-model="form.phone" type="tel" maxlength="50" autocomplete="off" class="w-full" /></UFormField>
    <UCheckbox v-model="form.accepts_marketing" label="Accepts marketing" description="Only with their consent." :ui="{ description: 'text-default' }" />
    <div class="flex gap-2">
      <UButton type="submit" :disabled="busy">Save</UButton>
      <UButton color="neutral" variant="ghost" @click="emit('close')">Cancel</UButton>
    </div>
  </form>
</template>

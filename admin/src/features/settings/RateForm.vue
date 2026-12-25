<script setup lang="ts">
import { ref } from 'vue';
import type { Schemas } from '@/api/client';
import { blankRate, toRateForm, toRateInput } from './rates';

const props = defineProps<{ zone: Schemas['Zone']; rate?: Schemas['Rate']; currency: string; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['RateInput']]; cancel: [] }>();
const form = ref(props.rate ? toRateForm(props.rate, props.currency) : blankRate());
const problem = ref('');
const kinds = [{ label: 'Every order', value: 'flat' }, { label: 'By weight (g)', value: 'weight' }, { label: `By order value (${props.currency})`, value: 'price' }];
const save = () => {
  problem.value = '';
  try {
    emit('save', toRateInput(form.value, props.zone.id, props.currency));
  } catch (e) {
    problem.value = (e as Error).message;
  }
};
</script>

<template>
  <form class="flex flex-wrap items-end gap-4 py-3" :aria-label="rate ? `Rate ${rate.name}` : `New rate for ${zone.name}`" @submit.prevent="save">
    <UFormField label="Rate name" required><UInput v-model="form.name" required maxlength="255" placeholder="Standard post" /></UFormField>
    <UFormField :label="`Price (${currency})`" required><UInput v-model="form.price" required inputmode="decimal" class="w-28" /></UFormField>
    <UFormField label="Applies to"><USelect v-model="form.kind" :items="kinds" value-key="value" class="w-52" /></UFormField>
    <template v-if="form.kind !== 'flat'">
      <UFormField label="From"><UInput v-model="form.from" inputmode="decimal" placeholder="0" class="w-28" /></UFormField>
      <UFormField label="Under"><UInput v-model="form.to" inputmode="decimal" placeholder="No limit" class="w-28" /></UFormField>
    </template>
    <UFormField :label="`Free for orders from (${currency})`"><UInput v-model="form.free" inputmode="decimal" placeholder="Never" class="w-40" /></UFormField>
    <UButton type="submit" :disabled="busy">Save rate</UButton>
    <UButton color="neutral" variant="ghost" @click="emit('cancel')">Cancel</UButton>
    <p v-if="problem" role="alert" class="basis-full text-highlighted">{{ problem }}</p>
  </form>
</template>

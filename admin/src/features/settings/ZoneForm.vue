<script setup lang="ts">
import { ref } from 'vue';
import type { Schemas } from '@/api/client';
import { countries } from '@/lib/core';

const props = defineProps<{ zone?: Schemas['Zone']; busy: boolean }>();
const emit = defineEmits<{ save: [Schemas['ZoneInput']]; cancel: [] }>();
const items = countries().map((c) => ({ label: c.name, value: c.code }));
const form = ref({ name: props.zone?.name ?? '', countries: props.zone?.countries ?? [], provinces: props.zone?.provinces.join(', ') ?? '' });
const save = () => emit('save', { name: form.value.name.trim(), countries: form.value.countries, provinces: form.value.provinces.split(',').map((p) => p.trim()).filter(Boolean) });
</script>

<template>
  <form class="flex flex-wrap items-end gap-4" :aria-label="zone ? `Zone ${zone.name}` : 'New zone'" @submit.prevent="save">
    <UFormField label="Zone name" required><UInput v-model="form.name" required maxlength="255" placeholder="Australia" /></UFormField>
    <UFormField label="Countries" required><USelectMenu v-model="form.countries" multiple :items="items" value-key="value" placeholder="Choose" class="w-56" /></UFormField>
    <UFormField label="Only these regions" help="Codes such as NSW, VIC. Empty = all." :ui="{ help: 'text-default' }"><UInput v-model="form.provinces" /></UFormField>
    <UButton type="submit" :disabled="busy || !form.countries.length">Save zone</UButton>
    <UButton color="neutral" variant="ghost" @click="emit('cancel')">Cancel</UButton>
  </form>
</template>

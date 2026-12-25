<script setup lang="ts">
import { useRouter } from 'vue-router';
import { api, body, type Schemas } from '@/api/client';
import PagePanel from '@/components/PagePanel.vue';
import { useTask } from '@/lib/task';
import ProfileForm from './ProfileForm.vue';

const router = useRouter();
const { busy, error, run } = useTask();
const save = (c: Schemas['NewCustomer']) =>
  run(async () => {
    const { id } = await body(api.POST('/admin/api/v1/customers', { body: c }));
    await router.push({ name: 'customer', params: { id } });
  });
</script>

<template>
  <PagePanel id="new-customer" title="New customer" :error="error">
    <UCard class="max-w-xl"><ProfileForm :busy="busy" @save="save" @close="router.push({ name: 'customers' })" /></UCard>
  </PagePanel>
</template>

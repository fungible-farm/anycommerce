<script setup lang="ts">
import { ref } from 'vue';
import { api, body, type Schemas } from '@/api/client';
import { allows, session } from '@/auth/session';
import PagePanel from '@/components/PagePanel.vue';
import { count, date, dateTime } from '@/lib/format';
import { useTask } from '@/lib/task';
import SettingsNav from './SettingsNav.vue';

const { busy, error, run } = useTask();
const staff = ref<Schemas['StaffMember'][]>([]);
const keys = ref<Schemas['ApiKey'][]>();
const created = ref<Schemas['ApiKeyCreated']>();
const form = ref<{ name: string; role: 'staff' | 'admin' }>({ name: '', role: 'staff' });
const revoking = ref('');
const roles = [{ label: 'Staff: orders and stock', value: 'staff' }, { label: 'Admin: everything but domains', value: 'admin' }];
const reload = async () => {
  const [s, k] = await Promise.all([body(api.GET('/admin/api/v1/staff')), body(api.GET('/admin/api/v1/api-keys'))]);
  staff.value = s;
  keys.value = k;
};
const change = (work: () => Promise<unknown>) => run(async () => { await work(); revoking.value = ''; await reload(); });
const at = (id: string) => ({ params: { path: { id } } });
const create = () => change(async () => { created.value = await body(api.POST('/admin/api/v1/api-keys', { body: { ...form.value, name: form.value.name.trim() } })); form.value.name = ''; });
void run(reload);
</script>

<template>
  <PagePanel id="access" title="Settings" :error="error">
    <SettingsNav />
    <UCard as="section" aria-label="Staff">
      <template #header><h2 class="font-semibold text-highlighted">Staff</h2></template>
      <ul class="divide-y divide-default">
        <li v-for="p in staff" :key="p.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
          <span class="grow text-highlighted">{{ p.email }}<template v-if="p.id === session.me?.id"> (you)</template></span>
          <span class="capitalize">{{ p.role }}</span>
          <span>{{ p.entra ? 'Microsoft' : 'Password' }}</span>
          <span>{{ p.last_sign_in ? `Last sign-in ${dateTime(p.last_sign_in)}` : 'Has not signed in' }}</span>
          <UButton v-if="p.sessions && p.id !== session.me?.id && (p.role !== 'owner' || allows('owner'))" size="sm" color="neutral" variant="outline" :disabled="busy" :aria-label="`Sign out (${count(p.sessions, 'session')}): ${p.email}`" @click="change(() => api.DELETE('/admin/api/v1/staff/{id}/sessions', at(p.id)))">Sign out ({{ count(p.sessions, 'session') }})</UButton>
        </li>
      </ul>
      <template #footer>Give or remove access, and set roles, in Microsoft Entra. Signing someone out does not remove their access.</template>
    </UCard>
    <UCard as="section" aria-label="API keys">
      <template #header><h2 class="font-semibold text-highlighted">API keys</h2></template>
      <UAlert v-if="created" role="status" color="success" variant="subtle" icon="i-lucide-key-round" title="Copy the key now. It is not shown again." class="mb-4" :ui="{ title: 'text-highlighted', description: 'text-highlighted' }">
        <template #description><code class="break-all" data-testid="new-key">{{ created.token }}</code></template>
      </UAlert>
      <p v-if="keys && !keys.length">No keys yet. A key lets another program use this shop's API.</p>
      <ul class="divide-y divide-default">
        <li v-for="k in keys" :key="k.id" class="flex flex-wrap items-center gap-x-6 gap-y-1 py-2">
          <span class="grow text-highlighted">{{ k.name }}</span>
          <span class="capitalize">{{ k.role }}</span>
          <span>{{ k.last_used_at ? `Last used ${dateTime(k.last_used_at)}` : 'Never used' }}</span>
          <span v-if="k.revoked_at">Revoked {{ date(k.revoked_at) }}</span>
          <UButton v-else-if="revoking !== k.id" size="sm" color="neutral" variant="outline" :aria-label="`Revoke ${k.name}`" @click="revoking = k.id">Revoke</UButton>
          <UButton v-else size="sm" color="error" variant="outline" class="text-highlighted" :disabled="busy" @click="change(() => api.DELETE('/admin/api/v1/api-keys/{id}', at(k.id)))">Stop it for good</UButton>
        </li>
      </ul>
      <template #footer>
        <form class="flex flex-wrap items-end gap-4" @submit.prevent="create">
          <UFormField label="Name of the new key" required><UInput v-model="form.name" required maxlength="100" placeholder="Accounting sync" /></UFormField>
          <UFormField label="It may do"><USelect v-model="form.role" :items="roles" value-key="value" class="w-64" /></UFormField>
          <UButton type="submit" icon="i-lucide-plus" :disabled="busy || !form.name.trim()">Create</UButton>
        </form>
      </template>
    </UCard>
  </PagePanel>
</template>

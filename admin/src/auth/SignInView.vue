<script setup lang="ts">
import { onMounted, reactive } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ApiError } from '@/api/client';
import { session, signInWithEntra, signInWithPassword } from '@/auth/session';
import { staffSso } from '@/auth/staff';
import { useTask } from '@/lib/task';

const NEXT = 'after-sign-in';
const route = useRoute();
const router = useRouter();
const { busy, error, run } = useTask();
// with Microsoft sign-in the shop is fixed by the build, so there is nothing to type
const shop = import.meta.env.VITE_SHOP_HANDLE || '';
// on the shop's own machine (`just store-desk`) the owner's password stays usable as the way in when SSO is down
const sso = shop && location.hostname !== '127.0.0.1' ? staffSso() : null;
const login = reactive({ shop, email: '', password: '' });

/** Only paths inside this app: `next` comes from the address bar. */
const inside = (p: unknown) => (typeof p === 'string' && p.startsWith('/') && !p.startsWith('//') ? p : '/');

const signIn = () =>
  run(async () => {
    try {
      await signInWithPassword(login.shop, login.email, login.password);
    } catch (e) {
      throw e instanceof ApiError && e.status === 401 ? new Error('Wrong shop, email or password.') : e;
    }
    login.password = '';
    await router.replace(inside(route.query.next));
  });

const toMicrosoft = () =>
  run(async () => {
    sessionStorage.setItem(NEXT, inside(route.query.next)); // Entra returns to one registered address
    await sso!.start();
  });

/** Back from Microsoft: `?code&state`, or `?error&state` when it refused. */
const fromMicrosoft = () =>
  run(async () => {
    try {
      await signInWithEntra(shop, await sso!.finish());
    } catch (e) {
      await router.replace({ name: 'sign-in' }); // the code is spent: keep it out of the history
      if (e instanceof ApiError && e.status === 403) throw new Error('Your Microsoft account has no role in this shop.');
      if (e instanceof ApiError && e.status === 401) throw new Error('The shop did not accept the Microsoft sign-in.');
      throw e;
    }
    await router.replace(inside(sessionStorage.getItem(NEXT)));
    sessionStorage.removeItem(NEXT);
  });

onMounted(() => {
  if (sso && route.query.state) void fromMicrosoft();
});
</script>

<template>
  <main class="flex min-h-dvh items-center justify-center p-4">
    <UCard class="w-full max-w-sm">
      <template #header><h1 class="text-lg font-semibold text-highlighted">Sign in to the admin</h1></template>
      <UAlert v-if="error || session.notice" role="alert" class="mb-4" variant="subtle" :ui="{ title: 'text-highlighted' }" :color="error ? 'error' : 'warning'" :title="error ?? session.notice!" />

      <UButton v-if="sso" block size="lg" icon="i-lucide-log-in" :loading="busy" data-testid="admin-sso" @click="toMicrosoft">Sign in with Microsoft</UButton>
      <form v-else class="flex flex-col gap-4" @submit.prevent="signIn">
        <UFormField label="Shop"><UInput v-model="login.shop" required autocomplete="organization" class="w-full" /></UFormField>
        <UFormField label="Email"><UInput v-model="login.email" type="email" required autocomplete="username" class="w-full" /></UFormField>
        <UFormField label="Password"><UInput v-model="login.password" type="password" required autocomplete="current-password" class="w-full" /></UFormField>
        <UButton type="submit" block :loading="busy">Sign in</UButton>
      </form>
    </UCard>
  </main>
</template>

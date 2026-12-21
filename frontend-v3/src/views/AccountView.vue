<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, ApiError } from '@/api';
import { useAuthStore } from '@/stores/auth';
import type { CustomerProfile } from '@/types';

const auth = useAuthStore();
const me = ref<CustomerProfile | null>(null);
const error = ref('');

onMounted(async () => {
  await auth.init();
  if (!auth.signedIn) return;
  try {
    me.value = await api.me();
  } catch (e) {
    // 422: the IdP has not verified the email yet (backend links accounts by verified email only)
    error.value = e instanceof ApiError && e.status === 422 ? 'Please verify your email address, then sign in again.' : String(e);
  }
});
</script>

<template>
  <section>
    <h1>Account</h1>
    <p v-if="!auth.enabled">Sign-in is not available in this shop.</p>
    <p v-else-if="!auth.signedIn">
      <button type="button" data-testid="account-sign-in" @click="auth.signIn('/account')">Sign in</button>
    </p>
    <p v-else-if="error" class="error" data-testid="account-error">{{ error }}</p>
    <dl v-else-if="me" data-testid="account-profile">
      <dt>Email</dt>
      <dd>{{ me.email }}</dd>
      <dt>Name</dt>
      <dd>{{ [me.first_name, me.last_name].filter(Boolean).join(' ') || '—' }}</dd>
    </dl>
  </section>
</template>

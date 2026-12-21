<script setup lang="ts">
// Zitadel redirects here with ?code&state; finish the PKCE exchange and go back where the shopper was.
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const router = useRouter();
const error = ref('');

onMounted(async () => {
  try {
    await router.replace(await auth.completeSignIn());
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
});
</script>

<template>
  <p v-if="error" class="error" data-testid="auth-error">Sign-in failed: {{ error }}</p>
  <p v-else>Signing you in…</p>
</template>

<script setup lang="ts">
import AppShell from '@/layout/AppShell.vue';
import { session } from '@/auth/session';
</script>

<template>
  <UApp>
    <AppShell v-if="session.me && !$route.meta.public && !$route.meta.bare"><RouterView /></AppShell>
    <RouterView v-else />
  </UApp>
</template>

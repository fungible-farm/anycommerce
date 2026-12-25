<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { allows, session, signOut } from '@/auth/session';
import { menu } from './menu';

const route = useRoute();
const router = useRouter();
const items = computed(() => menu.filter((m) => allows(m.role)).map((m) => ({ ...m, active: route.path.startsWith(router.resolve(m.to).path) })));
const groups = computed(() => [{ id: 'go', label: 'Go to', items: items.value }]);
const leave = () => signOut().finally(() => router.push({ name: 'sign-in' }));
</script>

<template>
  <UDashboardGroup unit="rem" storage="local">
    <UDashboardSidebar id="menu" collapsible :min-size="12" :default-size="15" :max-size="20" :ui="{ footer: 'border-t border-default' }">
      <template #header="{ collapsed }">
        <span v-if="!collapsed" class="truncate font-semibold text-highlighted" data-testid="shop-name">{{ session.me?.shop.name }}</span>
        <UIcon v-else name="i-lucide-store" class="mx-auto size-5" />
      </template>
      <template #default="{ collapsed }">
        <UDashboardSearchButton :collapsed="collapsed" />
        <UNavigationMenu orientation="vertical" :collapsed="collapsed" :items="items" aria-label="Main" />
      </template>
      <template #footer="{ collapsed }">
        <div v-if="!collapsed" class="min-w-0 flex-1 text-sm">
          <div class="truncate text-highlighted" data-testid="me-name">{{ session.me?.name }}</div>
          <div class="text-muted capitalize" data-testid="me-role">{{ session.me?.role }}</div>
        </div>
        <UButton icon="i-lucide-log-out" color="neutral" variant="ghost" aria-label="Sign out" @click="leave" />
      </template>
    </UDashboardSidebar>
    <UDashboardSearch :groups="groups" />
    <slot />
  </UDashboardGroup>
</template>

<script setup lang="ts">
// One screen beside the sidebar: title, actions, error, content.
defineProps<{ id: string; title: string; error?: string | null }>();
</script>

<template>
  <UDashboardPanel :id="id">
    <template #header>
      <UDashboardNavbar :title="title">
        <template #leading><UDashboardSidebarCollapse /></template>
        <template #right><slot name="actions" /></template>
      </UDashboardNavbar>
    </template>
    <template #body>
      <UAlert v-if="error" role="alert" color="error" variant="subtle" icon="i-lucide-circle-alert" :title="error" :ui="{ title: 'text-highlighted' }" />
      <!-- one block, so the scrolling flex column cannot squeeze (and clip) its cards -->
      <div class="flex flex-col gap-4 sm:gap-6"><slot /></div>
    </template>
  </UDashboardPanel>
</template>

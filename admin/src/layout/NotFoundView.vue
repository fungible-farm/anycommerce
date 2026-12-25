<script setup lang="ts">
import PagePanel from '@/components/PagePanel.vue';
</script>

<template>
  <PagePanel id="not-found" title="Page not found">
    <UEmpty icon="i-lucide-circle-alert" description="It does not exist, or your role does not include it." />
  </PagePanel>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ what?: string }>(), { what: 'Page' });
</script>

<template>
  <section data-testid="not-found">
    <h1>{{ what }} not found</h1>
    <RouterLink to="/">Back to the shop</RouterLink>
  </section>
</template>

<script setup lang="ts">
defineProps<{ mainClass?: string }>()
</script>

<template>
  <div class="paper-page">
    <slot name="notice" />
    <main :class="mainClass"><slot /></main>
    <slot name="navigation" />
  </div>
</template>

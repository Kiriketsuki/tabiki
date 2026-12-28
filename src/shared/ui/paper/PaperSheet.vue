<script setup lang="ts">
defineProps<{ split?: boolean; fold?: boolean }>()
</script>

<template>
  <div
    class="paper-sheet"
    :class="{ 'paper-split': split, 'paper-fold': fold }"
  >
    <slot />
  </div>
</template>

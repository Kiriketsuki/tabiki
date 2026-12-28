<script setup lang="ts">
defineProps<{ stamp?: boolean }>()
</script>

<template>
  <span class="paper-tag" :class="{ 'tabiki-stamp': stamp }"><slot /></span>
</template>

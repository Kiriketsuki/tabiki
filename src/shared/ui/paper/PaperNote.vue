<script setup lang="ts">
defineProps<{ text: string }>()
</script>

<template>
  <p v-if="text.trim()" class="paper-note tabiki-hand" dir="auto">{{ text }}</p>
</template>

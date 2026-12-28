<script setup lang="ts">
import SafeQuestion from './SafeQuestion.vue'

/** Asks before a form drops the words that nobody saved. */
const emit = defineEmits<{ stay: []; leave: [] }>()
</script>

<template>
  <SafeQuestion
    question="Leave without saving?"
    keep-label="Keep writing"
    lose-label="Leave"
    @keep="emit('stay')"
    @lose="emit('leave')"
  />
</template>

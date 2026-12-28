<script setup lang="ts">
import SafeQuestion from './SafeQuestion.vue'

/** Asks before a form drops the words that nobody saved. */
const emit = defineEmits<{ stay: []; leave: [] }>()
</script>

<template>
  <SafeQuestion
    question="Leave without saving?"
    stay-label="Cancel"
    go-label="Leave"
    @stay="emit('stay')"
    @go="emit('leave')"
  />
</template>

<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { PaperButton } from './paper'
import FieldIcon from './FieldIcon.vue'

/** Asks before a form drops the words that nobody saved. */
const emit = defineEmits<{ stay: []; leave: [] }>()

// The safe answer gets the focus, so Enter never drops the words.
const stay = useTemplateRef<InstanceType<typeof PaperButton>>('stay')
onMounted(() => (stay.value?.$el as HTMLElement | undefined)?.focus())
</script>

<template>
  <div class="leave-question" role="group" aria-label="Leave without saving?">
    <span>Leave without saving?</span>
    <PaperButton ref="stay" @click="emit('stay')">
      <FieldIcon name="close" /> Cancel
    </PaperButton>
    <PaperButton class="leave-question__leave" @click="emit('leave')">
      Leave
    </PaperButton>
  </div>
</template>

<style scoped>
.leave-question {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
}

.leave-question > span {
  flex: 1;
}

.leave-question__leave {
  color: var(--paper-pen);
}
</style>

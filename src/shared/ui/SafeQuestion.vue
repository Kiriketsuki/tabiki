<script setup lang="ts">
import { onMounted, useTemplateRef } from 'vue'
import { PaperButton } from './paper'
import FieldIcon from './FieldIcon.vue'

/** Asks before something goes away for good. */
defineProps<{
  question: string
  /** What else goes away. */
  note?: string
  /** The answer that keeps everything. */
  stayLabel: string
  /** The answer that lets it go. */
  goLabel: string
}>()
const emit = defineEmits<{ stay: []; go: [] }>()

// The safe answer gets the focus, so Enter never loses anything.
const safe = useTemplateRef<InstanceType<typeof PaperButton>>('safe')
onMounted(() => (safe.value?.$el as HTMLElement | undefined)?.focus())
</script>

<template>
  <div class="safe-question" role="group" :aria-label="question">
    <span class="safe-question__words">
      {{ question }}
      <small v-if="note">{{ note }}</small>
    </span>
    <PaperButton ref="safe" @click="emit('stay')">
      <FieldIcon name="close" /> {{ stayLabel }}
    </PaperButton>
    <PaperButton class="safe-question__go" @click="emit('go')">
      {{ goLabel }}
    </PaperButton>
  </div>
</template>

<style scoped>
.safe-question {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
}

.safe-question__words {
  flex: 1;
}

.safe-question__words small {
  display: block;
  overflow-wrap: anywhere;
}

.safe-question__go {
  color: var(--paper-pen);
}
</style>

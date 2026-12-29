<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'
import { PaperButton } from './paper'

/** The one form of a question before something goes away. */
defineProps<{
  question: string
  /** What else goes away. */
  note?: string
  /** True shows that there is no way back. */
  isFinal?: boolean
  /** The answer that keeps everything. */
  keepLabel: string
  /** The answer that lets it go. */
  loseLabel: string
  /** The work runs, so no answer counts. */
  isBusy?: boolean
}>()
const emit = defineEmits<{ keep: []; lose: [] }>()

// The safe answer gets the focus, so Enter never loses anything.
const safe = useTemplateRef<InstanceType<typeof PaperButton>>('safe')
const whole = useTemplateRef<HTMLElement>('whole')
let view: IntersectionObserver | undefined

/** A question can sit inside a window that scrolls as well as the page. */
function scrollPosition(question: HTMLElement): number {
  let top = 0
  for (let part = question.parentElement; part; part = part.parentElement)
    top += part.scrollTop
  return top
}

onMounted(() => {
  ;(safe.value?.$el as HTMLElement | undefined)?.focus()
  const question = whole.value
  if (!question) return
  // Firefox moves only the focused answer into view, and not what it is about.
  const show = () =>
    question.scrollIntoView?.({ block: 'nearest', behavior: 'instant' })
  show()
  if (!globalThis.IntersectionObserver) return

  // A late file above the question can push it out of sight without a scroll.
  // When the person scrolls away, leave the page where they put it.
  let top = scrollPosition(question)
  view = new IntersectionObserver(
    (entries, observer) => {
      if (entries.at(-1)?.intersectionRatio === 1) return
      if (scrollPosition(question) !== top) return observer.disconnect()
      show()
      top = scrollPosition(question)
    },
    { threshold: 1 },
  )
  view.observe(question)
})
onUnmounted(() => view?.disconnect())

// The page can scroll when the question comes, so an answer can stand where the
// first button was. The second tap of a double tap must not lose anything.
const DOUBLE_TAP_MS = 500
const canLose = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onMounted(() => {
  timer = setTimeout(() => (canLose.value = true), DOUBLE_TAP_MS)
})
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div ref="whole" class="safe-question" role="group" :aria-label="question">
    <slot name="question">
      <strong>{{ question }}</strong>
    </slot>
    <p v-if="note">{{ note }}</p>
    <!-- More about the loss. -->
    <slot />
    <p v-if="isFinal">You cannot undo this.</p>
    <!-- A way to save something first, or a problem. -->
    <slot name="help" />
    <div class="safe-question__answers">
      <PaperButton
        ref="safe"
        kind="primary"
        :disabled="isBusy"
        @click="emit('keep')"
      >
        {{ keepLabel }}
      </PaperButton>
      <PaperButton
        class="safe-question__lose"
        :disabled="!canLose || isBusy"
        @click="emit('lose')"
      >
        {{ loseLabel }}
      </PaperButton>
    </div>
  </div>
</template>

<style scoped>
/* A section can place its parts at the start. The answers still share its width. */
.safe-question {
  display: grid;
  inline-size: 100%;
  gap: var(--paper-unit);
  overflow-wrap: anywhere;
}

.safe-question__answers {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--paper-gap);
  margin-block-start: var(--paper-gap);
}

.safe-question__lose:enabled {
  border-color: var(--paper-pen);
  color: var(--paper-pen);
}
</style>

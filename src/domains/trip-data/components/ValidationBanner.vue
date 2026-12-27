<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, computed, watch } from 'vue'
import type { ValidationIssue } from '@/lib/trkip-format'

interface Props {
  errors: readonly ValidationIssue[]
  warnings: readonly ValidationIssue[]
}

const props = defineProps<Props>()
// Something to correct stops the import, so its reasons are open from the start.
const expanded = ref(props.errors.length > 0)
watch(
  () => props.errors.length > 0,
  (hasErrors) => {
    if (hasErrors) expanded.value = true
  },
)

const state = computed<'success' | 'warning' | 'error'>(() => {
  if (props.errors.length > 0) return 'error'
  if (props.warnings.length > 0) return 'warning'
  return 'success'
})

const summary = computed(() => {
  if (state.value === 'success') return 'Everything is fine'
  if (state.value === 'warning') {
    const n = props.warnings.length
    return `${n} thing${n === 1 ? '' : 's'} to check`
  }
  const n = props.errors.length
  return `${n} thing${n === 1 ? '' : 's'} to correct`
})

const allIssues = computed(() => [...props.errors, ...props.warnings])

function toggle() {
  if (allIssues.value.length > 0) {
    expanded.value = !expanded.value
  }
}

function severityIcon(severity: ValidationIssue['severity']): string {
  return severity === 'error' ? 'close' : 'warning'
}
</script>

<template>
  <div
    class="answer"
    :data-state="state"
    :role="state === 'error' ? 'alert' : undefined"
  >
    <!-- The rows stay outside the button: screen readers flatten its content. -->
    <component
      :is="allIssues.length > 0 ? 'button' : 'div'"
      :type="allIssues.length > 0 ? 'button' : undefined"
      class="answer__summary"
      :aria-expanded="allIssues.length > 0 ? expanded : undefined"
      @click="toggle"
    >
      <FieldIcon :name="state === 'success' ? 'check' : 'warning'" />
      <strong>{{ summary }}</strong>
      <small v-if="allIssues.length > 0">
        {{ expanded ? 'Hide' : 'Show' }}
        <FieldIcon :name="expanded ? 'up' : 'down'" />
      </small>
    </component>

    <p v-if="state === 'error'">
      Tabiki cannot import this trip yet. Correct your files, tap Back and add
      them again.
    </p>

    <ul v-if="expanded && allIssues.length > 0">
      <li v-for="(issue, i) in allIssues" :key="i">
        <FieldIcon :name="severityIcon(issue.severity)" />
        <span class="sr-only">{{
          issue.severity === 'error' ? 'To correct:' : 'To check:'
        }}</span>
        <span>
          {{ issue.message }}
          <small v-if="issue.file">{{ issue.file }}</small>
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.answer {
  display: grid;
  gap: var(--paper-gap);
}

.answer__summary {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  inline-size: 100%;
  min-block-size: var(--paper-hit);
  color: var(--paper-pen);
  text-align: start;
}

.answer[data-state='success'] .answer__summary {
  color: var(--paper-stamp);
}

.answer__summary strong {
  flex: 1;
  font: var(--paper-title);
}

.answer__summary small {
  display: inline-flex;
  align-items: center;
  gap: var(--paper-unit);
}

.answer svg {
  flex: none;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}

.answer li {
  display: flex;
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
  border-block-start: var(--paper-line);
}

.answer li > svg {
  color: var(--paper-pen);
}

.answer li small {
  display: block;
}
</style>

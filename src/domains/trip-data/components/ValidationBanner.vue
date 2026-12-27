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
    :role="state === 'error' ? 'alert' : undefined"
    :class="[
      'rounded-[var(--radius-paper)] border transition-colors',
      state === 'success' &&
        'bg-[color-mix(in_oklch,var(--color-accent-success)_10%,transparent)] border-[var(--color-accent-success)]',
      state === 'warning' &&
        'bg-[color-mix(in_oklch,var(--color-accent-danger)_8%,transparent)] border-[var(--color-accent-danger)]',
      state === 'error' &&
        'bg-[color-mix(in_oklch,var(--color-accent-danger)_10%,transparent)] border-[var(--color-accent-danger)]',
    ]"
  >
    <!-- Summary row -->
    <!-- The rows stay outside the button: screen readers flatten its content. -->
    <component
      :is="allIssues.length > 0 ? 'button' : 'div'"
      :type="allIssues.length > 0 ? 'button' : undefined"
      class="flex w-full items-center justify-between gap-2 p-[var(--space-3)] text-left"
      :class="allIssues.length > 0 && 'cursor-pointer'"
      :aria-expanded="allIssues.length > 0 ? expanded : undefined"
      @click="toggle"
    >
      <div class="flex items-center gap-2">
        <span
          :class="[
            'text-[length:var(--text-sm)] font-semibold',
            state === 'success' && 'text-[var(--color-accent-success)]',
            state === 'warning' && 'text-[var(--color-accent-danger)]',
            state === 'error' && 'text-[var(--color-accent-danger)]',
          ]"
          :style="{ fontFamily: 'var(--font-body)' }"
        >
          {{ summary }}
        </span>
      </div>
      <span
        v-if="allIssues.length > 0"
        class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)] select-none"
        :style="{ fontFamily: 'var(--font-body)' }"
      >
        <FieldIcon :name="expanded ? 'up' : 'down'" />
        {{ expanded ? 'Hide' : 'Show' }}
      </span>
    </component>

    <p
      v-if="state === 'error'"
      class="px-[var(--space-3)] pb-[var(--space-2)] text-[length:var(--text-sm)] text-[var(--color-ink)]"
      :style="{ fontFamily: 'var(--font-body)' }"
    >
      Tabiki cannot import this trip yet. Correct your files, tap Back and add
      them again.
    </p>

    <!-- Issue list (expanded) -->
    <ul
      v-if="expanded && allIssues.length > 0"
      class="flex flex-col gap-[var(--space-1)] px-[var(--space-3)] pb-[var(--space-3)]"
    >
      <li
        v-for="(issue, i) in allIssues"
        :key="i"
        class="flex items-start gap-[var(--space-2)] text-[length:var(--text-sm)] text-[var(--color-ink)]"
        :style="{ fontFamily: 'var(--font-body)' }"
      >
        <span
          :class="[
            'mt-0.5 shrink-0 text-[length:var(--text-xs)] font-bold',
            issue.severity === 'error'
              ? 'text-[var(--color-accent-danger)]'
              : 'text-[var(--color-accent-danger)]',
          ]"
        >
          <FieldIcon :name="severityIcon(issue.severity)" />
          <span class="sr-only">{{
            issue.severity === 'error' ? 'To correct:' : 'To check:'
          }}</span>
        </span>
        <span class="flex flex-wrap gap-x-[var(--space-2)]">
          <span>{{ issue.message }}</span>
          <span
            v-if="issue.file"
            class="text-[length:var(--text-xs)] text-[var(--color-ink-dim)] italic"
            >{{ issue.file }}</span
          >
        </span>
      </li>
    </ul>
  </div>
</template>

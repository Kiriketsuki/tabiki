<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    outOfRangeDayCount: number
    /** Empty days outside the trip dates or without a date. */
    removableDayCount?: number
    /** Dates that two days with content share. The app cannot choose one. */
    doubleDates?: readonly string[]
  }>(),
  { doubleDates: () => [], removableDayCount: 0 },
)

const emit = defineEmits<{ remove: [] }>()

const label = computed(() => {
  const n = props.outOfRangeDayCount
  return n === 1
    ? '1 day falls outside the trip date range.'
    : `${n} days fall outside the trip date range.`
})

const doubleLabel = computed(
  () =>
    `Two days have the date ${props.doubleDates.join(', ')}. Move the stops of one day to the other day, then open the trip again.`,
)
</script>

<template>
  <div
    v-if="
      outOfRangeDayCount > 0 || removableDayCount > 0 || doubleDates.length > 0
    "
    class="date-range-warning"
    role="status"
    aria-live="polite"
  >
    <span class="date-range-warning__icon" aria-hidden="true"
      ><FieldIcon name="warning"
    /></span>
    <span class="date-range-warning__text">
      <template v-if="outOfRangeDayCount > 0">{{ label }}</template>
      <template v-if="outOfRangeDayCount > removableDayCount">
        Their stops stay in the trip.</template
      >
      <template v-if="doubleDates.length > 0"> {{ doubleLabel }}</template>
      <button
        v-if="removableDayCount > 0"
        type="button"
        class="date-range-warning__button"
        @click="emit('remove')"
      >
        {{ removableDayCount === 1 ? 'Remove empty day' : 'Remove empty days' }}
      </button>
    </span>
  </div>
</template>

<style scoped>
.date-range-warning {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0 var(--space-3) var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-paper);
  background: color-mix(
    in oklab,
    var(--color-accent-danger) 8%,
    var(--color-surface)
  );
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-accent-danger);
  line-height: 1.4;
}

.date-range-warning__icon {
  flex-shrink: 0;
  font-size: var(--text-sm);
}

.date-range-warning__text {
  flex: 1;
}

.date-range-warning__button {
  display: block;
  margin-top: var(--space-2);
  padding: var(--space-1) var(--space-3);
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-accent-danger);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
</style>

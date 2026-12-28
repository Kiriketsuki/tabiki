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
    ? '1 day is before or after your trip.'
    : `${n} days are before or after your trip.`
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
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
  border-block-end: var(--paper-line);
  color: var(--paper-pen);
  font: var(--paper-text);
}

.date-range-warning__icon {
  flex: none;
}

.date-range-warning__text {
  flex: 1;
  min-width: 0;
}

.date-range-warning__button {
  display: block;
  min-height: var(--paper-hit);
  margin-block-start: var(--paper-gap);
  padding-inline: var(--paper-gap);
  border: var(--paper-line);
  border-color: currentColor;
  font-weight: 700;
  cursor: pointer;
}
</style>

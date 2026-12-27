<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, nextTick, ref } from 'vue'
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  isBefore,
  isSameDay,
  isSameMonth,
  isValid,
  parse,
  startOfMonth,
} from 'date-fns'

const WEEKDAY_LABELS = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const

const props = defineProps<{
  month: Date
  selectedDate?: string
  min?: string
}>()

const emit = defineEmits<{
  showMonth: [month: Date]
  select: [date: Date]
}>()

const monthStart = computed(() => startOfMonth(props.month))
const monthEnd = computed(() => endOfMonth(props.month))

const days = computed(() =>
  eachDayOfInterval({
    start: monthStart.value,
    end: monthEnd.value,
  }),
)

const selectedDay = computed(() => {
  if (!props.selectedDate) return null
  const parsed = parse(props.selectedDate, 'yyyy-MM-dd', new Date())
  return isValid(parsed) ? parsed : null
})

const minDay = computed(() => {
  if (!props.min) return null
  const parsed = parse(props.min, 'yyyy-MM-dd', new Date())
  return isValid(parsed) ? parsed : null
})

const leadingEmptyCells = computed(() =>
  Array.from(
    { length: monthStart.value.getDay() },
    (_, index) => `leading-${index}`,
  ),
)

const trailingEmptyCells = computed(() => {
  const usedSlots = leadingEmptyCells.value.length + days.value.length
  const remainder = usedSlots % 7

  if (remainder === 0) {
    return [] as string[]
  }

  return Array.from(
    { length: 7 - remainder },
    (_, index) => `trailing-${index}`,
  )
})

function isSelected(date: Date): boolean {
  return selectedDay.value ? isSameDay(date, selectedDay.value) : false
}

function isBeforeMin(date: Date): boolean {
  return minDay.value ? isBefore(date, minDay.value) : false
}

const gridRef = ref<HTMLElement | null>(null)
const movedTo = ref<Date | null>(null)

/** The Tab key stops only at this day. The arrow keys go on from here. */
const tabDay = computed(() => {
  const wanted = [movedTo.value, selectedDay.value].find(
    (day) => day && isSameMonth(day, props.month) && !isBeforeMin(day),
  )
  return wanted ?? days.value.find((day) => !isBeforeMin(day)) ?? null
})

const isTabDay = (date: Date): boolean =>
  tabDay.value !== null && isSameDay(date, tabDay.value)

function focusDay(): void {
  gridRef.value?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
}

defineExpose({ focusDay })

const STEPS: Record<string, (day: Date) => Date> = {
  ArrowLeft: (day) => addDays(day, -1),
  ArrowRight: (day) => addDays(day, 1),
  ArrowUp: (day) => addDays(day, -7),
  ArrowDown: (day) => addDays(day, 7),
  PageUp: (day) => addMonths(day, -1),
  PageDown: (day) => addMonths(day, 1),
}

async function handleDayKeydown(event: KeyboardEvent, day: Date) {
  const step = STEPS[event.key]
  if (!step) return
  event.preventDefault()
  const next = step(day)
  const target = minDay.value && isBeforeMin(next) ? minDay.value : next
  movedTo.value = target
  if (!isSameMonth(target, props.month)) {
    emit('showMonth', startOfMonth(target))
  }
  await nextTick()
  focusDay()
}
</script>

<template>
  <div class="month-grid" data-testid="month-grid">
    <header class="month-grid__header">
      <button
        type="button"
        class="month-grid__nav"
        aria-label="Previous month"
        @click="emit('showMonth', addMonths(monthStart, -1))"
      >
        <span aria-hidden="true"><FieldIcon name="back" /></span>
      </button>
      <p class="month-grid__label" aria-live="polite">
        {{ format(month, 'MMMM yyyy') }}
      </p>
      <button
        type="button"
        class="month-grid__nav"
        aria-label="Next month"
        @click="emit('showMonth', addMonths(monthStart, 1))"
      >
        <span aria-hidden="true"><FieldIcon name="next" /></span>
      </button>
    </header>

    <div class="month-grid__weekdays" aria-hidden="true">
      <span
        v-for="weekday in WEEKDAY_LABELS"
        :key="weekday"
        class="month-grid__weekday"
      >
        {{ weekday }}
      </span>
    </div>

    <div
      ref="gridRef"
      class="month-grid__days"
      role="group"
      :aria-label="format(month, 'MMMM yyyy')"
    >
      <span
        v-for="cell in leadingEmptyCells"
        :key="cell"
        class="month-grid__empty"
        aria-hidden="true"
      />
      <button
        v-for="date in days"
        :key="date.toISOString()"
        type="button"
        class="month-grid__day"
        :class="{
          'month-grid__day--selected': isSelected(date),
          'month-grid__day--disabled': isBeforeMin(date),
        }"
        :disabled="isBeforeMin(date)"
        :aria-label="format(date, 'EEEE, d MMMM yyyy')"
        :aria-pressed="isSelected(date)"
        :tabindex="isTabDay(date) ? 0 : -1"
        :data-iso="format(date, 'yyyy-MM-dd')"
        data-testid="month-grid-day"
        @keydown="handleDayKeydown($event, date)"
        @click="emit('select', date)"
      >
        {{ format(date, 'd') }}
      </button>
      <span
        v-for="cell in trailingEmptyCells"
        :key="cell"
        class="month-grid__empty"
        aria-hidden="true"
      />
    </div>
  </div>
</template>

<style scoped>
.month-grid {
  display: grid;
  gap: 12px;
}

.month-grid__header {
  display: grid;
  grid-template-columns: var(--tap-target) 1fr var(--tap-target);
  align-items: center;
  gap: 8px;
}

.month-grid__label {
  margin: 0;
  text-align: center;
  font-family: var(--font-display);
  font-size: var(--text-base);
  font-weight: 600;
  color: var(--color-ink);
}

.month-grid__nav {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap-target);
  height: var(--tap-target);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-ink);
  cursor: pointer;
}

.month-grid__weekdays,
.month-grid__days {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 2px;
}

.month-grid__weekday,
.month-grid__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 28px;
}

.month-grid__weekday {
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}

.month-grid__day {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--tap-target);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  cursor: pointer;
  transition:
    border-color var(--motion-feedback) var(--ease-standard),
    background var(--motion-feedback) var(--ease-standard),
    color var(--motion-feedback) var(--ease-standard);
}

.month-grid__day:hover:not(:disabled) {
  border-color: var(--color-accent-primary);
}

.month-grid__day--selected {
  border-color: var(--color-accent-primary);
  background: var(--color-accent-primary);
  color: var(--color-surface);
}

.month-grid__day--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  addMonths,
  format,
  isBefore,
  isValid,
  parse,
  startOfMonth,
} from 'date-fns'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import MonthGrid from './dateField/MonthGrid.vue'
import { parseDate } from './dateField/parseDate'

const props = withDefaults(
  defineProps<{
    modelValue: string
    placeholder?: string
    disabled?: boolean
    required?: boolean
    min?: string
  }>(),
  {
    placeholder: 'YYYY-MM-DD',
    disabled: false,
    required: false,
    min: undefined,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: Date]
}>()

const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const iconButtonRef = ref<HTMLButtonElement | null>(null)
const inputValue = ref(props.modelValue)
const lastValidIso = ref(props.modelValue)
const hintVisible = ref(false)
const hintTimer = ref<number | null>(null)
const isOpen = ref(false)
const isPressing = ref(false)
const calendarMonth = ref(startOfMonth(new Date()))

watch(
  () => props.modelValue,
  (value) => {
    inputValue.value = value
    lastValidIso.value = value
    const parsed = parse(value, 'yyyy-MM-dd', new Date())
    if (isValid(parsed)) {
      calendarMonth.value = startOfMonth(parsed)
    }
  },
  { immediate: true },
)

function clearHintTimer(): void {
  if (hintTimer.value != null) {
    window.clearTimeout(hintTimer.value)
    hintTimer.value = null
  }
}

function showInvalidHint(): void {
  hintVisible.value = true
  clearHintTimer()
  hintTimer.value = window.setTimeout(() => {
    hintVisible.value = false
    hintTimer.value = null
  }, 2000)
}

onUnmounted(clearHintTimer)

function setCalendarMonth(date: Date): void {
  calendarMonth.value = startOfMonth(date)
}

function isBeforeMin(date: Date): boolean {
  if (!props.min) return false
  const minDate = parse(props.min, 'yyyy-MM-dd', new Date())
  return isValid(minDate) ? isBefore(date, minDate) : false
}

function emitDate(date: Date): void {
  const iso = format(date, 'yyyy-MM-dd')
  inputValue.value = iso
  lastValidIso.value = iso
  hintVisible.value = false
  clearHintTimer()
  setCalendarMonth(date)
  emit('update:modelValue', iso)
  emit('change', date)
}

function revertToLastValid(): void {
  inputValue.value = lastValidIso.value
  const parsed = parse(lastValidIso.value, 'yyyy-MM-dd', new Date())
  if (isValid(parsed)) {
    setCalendarMonth(parsed)
  }
}

function commitInput(): void {
  isOpen.value = false
  const result = parseDate(inputValue.value)

  if (!result.ok || isBeforeMin(result.date)) {
    revertToLastValid()
    showInvalidHint()
    return
  }

  emitDate(result.date)
}

function openCalendar(): void {
  if (props.disabled || isOpen.value) return
  isOpen.value = true
  void nextTick(() => {
    rootRef.value
      ?.querySelector('.date-field__panel')
      ?.scrollIntoView?.({ block: 'nearest' })
  })
}

const hasTypedDate = (): boolean => inputValue.value !== lastValidIso.value

const isInside = (target: EventTarget | null): boolean =>
  target instanceof Node && rootRef.value?.contains(target) === true

function startPress(): void {
  isPressing.value = true
}

function endPress(): void {
  isPressing.value = false
}

function handleDocumentClick(event: Event): void {
  endPress()
  if (isInside(event.target)) return
  if (isOpen.value || hasTypedDate()) commitInput()
}

onMounted(() => {
  document.addEventListener('pointerdown', startPress, true)
  document.addEventListener('pointercancel', endPress, true)
  document.addEventListener('click', handleDocumentClick, true)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', startPress, true)
  document.removeEventListener('pointercancel', endPress, true)
  document.removeEventListener('click', handleDocumentClick, true)
})

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !isOpen.value) return
  // The dialog around the field stays open.
  event.preventDefault()
  event.stopPropagation()
  isOpen.value = false
  iconButtonRef.value?.focus()
}

function handleInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitInput()
    return
  }

  // Tab after a typed date is done. Without a new date it goes to the calendar.
  if (event.key === 'Tab' && hasTypedDate()) commitInput()
}

/**
 * During a press the click decides, not the focus. Safari gives a tapped button no
 * focus, so the calendar would close before the tap reaches the day. On a phone the
 * calendar is part of the page flow, so an early close also moves the other buttons.
 */
function handleFocusOut(event: FocusEvent): void {
  if (isPressing.value || isInside(event.relatedTarget)) return
  if (isOpen.value || hasTypedDate()) commitInput()
}

function handleMonthSelect(date: Date): void {
  emitDate(date)
  isOpen.value = false
  iconButtonRef.value?.focus()
}

function previousMonth(): void {
  calendarMonth.value = startOfMonth(addMonths(calendarMonth.value, -1))
}

function nextMonth(): void {
  calendarMonth.value = startOfMonth(addMonths(calendarMonth.value, 1))
}
</script>

<template>
  <div class="date-field">
    <div
      ref="rootRef"
      class="date-field__root"
      data-testid="date-field"
      @focusout="handleFocusOut"
      @keydown="handleKeydown"
    >
      <div
        class="date-field__surface"
        data-testid="date-field-surface"
        @click="openCalendar"
      >
        <!-- A phone keyboard would cover the calendar. A real keyboard still works. -->
        <input
          ref="inputRef"
          v-model="inputValue"
          type="text"
          class="date-field__input"
          :placeholder="props.placeholder"
          :disabled="props.disabled"
          :required="props.required"
          inputmode="none"
          autocomplete="off"
          spellcheck="false"
          data-testid="date-field-input"
          @focus="openCalendar"
          @keydown="handleInputKeydown"
        />

        <button
          ref="iconButtonRef"
          type="button"
          class="date-field__icon-button"
          :disabled="props.disabled"
          aria-label="Open the calendar"
          :aria-expanded="isOpen"
          data-testid="date-field-icon-button"
          @click.stop.prevent="openCalendar"
        >
          <FieldIcon name="calendar" width="16" height="16" />
        </button>
      </div>

      <p
        v-if="hintVisible"
        class="date-field__hint"
        role="status"
        aria-live="polite"
      >
        Tabiki cannot read this date. Write it like 2027-05-10.
      </p>

      <div
        v-if="isOpen"
        class="date-field__panel"
        data-testid="date-field-panel"
      >
        <MonthGrid
          :month="calendarMonth"
          :selected-date="lastValidIso"
          :min="props.min"
          @previous-month="previousMonth"
          @next-month="nextMonth"
          @select="handleMonthSelect"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.date-field {
  width: 100%;
}

.date-field__root {
  position: relative;
  width: 100%;
}

.date-field__surface {
  position: relative;
  width: 100%;
  cursor: text;
}

.date-field__input {
  width: 100%;
  min-width: 0;
  padding: 9px 40px 9px 11px;
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
}

.date-field__input:focus {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 1px;
}

.date-field__icon-button {
  position: absolute;
  top: 50%;
  right: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--tap-target);
  height: 100%;
  border: none;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
  transform: translateY(-50%);
}

.date-field__icon-button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.date-field__panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 20;
  width: min(320px, 100%);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-modal);
  background: var(--color-surface);
  box-shadow: var(--shadow-md);
  padding: 12px 8px;
}

/* A phone has no room below the field, so the calendar joins the page flow and
   scrolls with the dialog. */
@media (max-width: 480px) {
  .date-field__panel {
    position: static;
    width: 100%;
    margin-top: 8px;
  }
}

.date-field__hint {
  margin: 6px 0 0;
  font-size: var(--text-xs);
  color: var(--color-accent-danger);
}
</style>

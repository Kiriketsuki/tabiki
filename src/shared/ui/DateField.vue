<script setup lang="ts">
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/vue'
import { addMonths, format, isBefore, isValid, parse, startOfMonth } from 'date-fns'
import { nextTick, ref, watch } from 'vue'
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
const toggleButtonRef = ref<HTMLButtonElement | null>(null)
const inputValue = ref(props.modelValue)
const lastValidIso = ref(props.modelValue)
const hintVisible = ref(false)
const hintTimer = ref<number | null>(null)
const opening = ref(false)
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

function commitInput(close?: () => void): void {
  const result = parseDate(inputValue.value)

  if (!result.ok || isBeforeMin(result.date)) {
    revertToLastValid()
    showInvalidHint()
    close?.()
    return
  }

  emitDate(result.date)
  close?.()
}

function ensureOpen(open: boolean): void {
  if (props.disabled || open || opening.value) return
  opening.value = true
  toggleButtonRef.value?.click()
  void nextTick(() => {
    opening.value = false
  })
}

function handleSurfaceClick(open: boolean): void {
  if (document.activeElement !== inputRef.value) {
    inputRef.value?.focus()
    return
  }

  ensureOpen(open)
}

function handleInputFocus(open: boolean): void {
  ensureOpen(open)
}

function handleInputKeydown(event: KeyboardEvent, close: () => void): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitInput(close)
    return
  }

  if (event.key === 'Escape') {
    close()
  }
}

function handleFocusOut(event: FocusEvent, close: () => void): void {
  const nextTarget = event.relatedTarget as Node | null
  if (nextTarget && rootRef.value?.contains(nextTarget)) {
    return
  }
  commitInput(close)
}

function handleMonthSelect(date: Date, close: () => void): void {
  emitDate(date)
  close()
}

function previousMonth(): void {
  calendarMonth.value = startOfMonth(addMonths(calendarMonth.value, -1))
}

function nextMonth(): void {
  calendarMonth.value = startOfMonth(addMonths(calendarMonth.value, 1))
}
</script>

<template>
  <Popover v-slot="{ open, close }" class="date-field">
    <div
      ref="rootRef"
      class="date-field__root"
      data-testid="date-field"
      @focusout="handleFocusOut($event, close)"
    >
      <PopoverButton as="template">
        <button
          ref="toggleButtonRef"
          type="button"
          class="date-field__toggle"
          tabindex="-1"
          aria-hidden="true"
        >
          Toggle date picker
        </button>
      </PopoverButton>

      <div
        class="date-field__surface"
        data-testid="date-field-surface"
        @click="handleSurfaceClick(open)"
      >
        <input
          ref="inputRef"
          v-model="inputValue"
          type="text"
          class="date-field__input"
          :placeholder="props.placeholder"
          :disabled="props.disabled"
          :required="props.required"
          inputmode="text"
          autocomplete="off"
          spellcheck="false"
          data-testid="date-field-input"
          @focus="handleInputFocus(open)"
          @keydown="handleInputKeydown($event, close)"
        />

        <button
          type="button"
          class="date-field__icon-button"
          :disabled="props.disabled"
          aria-label="Open date picker"
          data-testid="date-field-icon-button"
          @click.stop.prevent="handleSurfaceClick(open)"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
        </button>
      </div>

      <p
        v-if="hintVisible"
        class="date-field__hint"
        role="status"
        aria-live="polite"
      >
        Couldn't read that date
      </p>

      <PopoverPanel
        class="date-field__panel"
        data-testid="date-field-panel"
      >
        <MonthGrid
          :month="calendarMonth"
          :selected-date="lastValidIso"
          :min="props.min"
          @previous-month="previousMonth"
          @next-month="nextMonth"
          @select="handleMonthSelect($event, close)"
        />
      </PopoverPanel>
    </div>
  </Popover>
</template>

<style scoped>
.date-field {
  width: 100%;
}

.date-field__root {
  position: relative;
  width: 100%;
}

.date-field__toggle {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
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
  border: 1px solid var(--color-border);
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
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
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
  padding: 12px;
}

.date-field__hint {
  margin: 6px 0 0;
  font-size: var(--text-xs);
  color: var(--color-accent-danger);
}
</style>

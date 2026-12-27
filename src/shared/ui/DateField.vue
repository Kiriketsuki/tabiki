<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { format, isValid, parse, startOfMonth } from 'date-fns'
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import MonthGrid from './dateField/MonthGrid.vue'
import { parseDate } from './dateField/parseDate'

const ISO = 'yyyy-MM-dd'

const props = withDefaults(
  defineProps<{
    modelValue: string
    /** The name of the field, for example "Start". It needs an own label tag. */
    label: string
    inputId: string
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

type Fault = 'unreadable' | 'early'

const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const iconButtonRef = ref<HTMLButtonElement | null>(null)
const gridRef = ref<InstanceType<typeof MonthGrid> | null>(null)
const inputValue = ref(props.modelValue)
const lastValidIso = ref(props.modelValue)
const fault = ref<Fault | null>(null)
const isOpen = ref(false)
const isPressing = ref(false)
const calendarMonth = ref(startOfMonth(new Date()))

const hasTypedDate = (): boolean => inputValue.value !== lastValidIso.value

/** A min that is no date limits nothing. Two ISO dates compare as texts. */
const isTooEarly = (iso: string, min = props.min): boolean =>
  !!min && isValid(parse(min, ISO, new Date())) && iso < min

const message = computed(() => {
  if (!fault.value) return ''
  const first = props.min ? ` The first date that works is ${props.min}.` : ''
  return fault.value === 'early'
    ? `This date is too early.${first}`
    : `Tabiki cannot read this date. Write it like 2027-05-10.${first}`
})

watch(
  () => props.modelValue,
  (value) => {
    inputValue.value = value
    lastValidIso.value = value
    fault.value = isTooEarly(value) ? 'early' : null
    const parsed = parse(value, ISO, new Date())
    if (isValid(parsed)) calendarMonth.value = startOfMonth(parsed)
  },
  { immediate: true },
)

// Another field can move the first date that works, also while the calendar is open.
watch(
  () => props.min,
  () => {
    if (isOpen.value) showUsableMonth()
    if (hasTypedDate()) {
      if (fault.value === 'early') commit()
      return
    }
    fault.value = isTooEarly(lastValidIso.value) ? 'early' : null
  },
)

function saveDate(date: Date): string {
  const iso = format(date, ISO)
  inputValue.value = iso
  lastValidIso.value = iso
  fault.value = null
  calendarMonth.value = startOfMonth(date)
  emit('update:modelValue', iso)
  emit('change', date)
  return iso
}

/**
 * Reads the text that the person sees. A wrong text stays in the field with a
 * message, because an old date in its place looks as if the app took the new one.
 *
 * @param min A form passes the date of another field here, because the property
 *            changes only after the next update of the page.
 * @returns The date as YYYY-MM-DD, or null if the field has no usable date.
 */
function commit(min = props.min): string | null {
  isOpen.value = false
  const current = parse(lastValidIso.value, ISO, new Date())
  const result = parseDate(
    inputValue.value,
    isValid(current) ? current : undefined,
  )
  if (!result.ok) {
    fault.value = 'unreadable'
    return null
  }
  if (isTooEarly(format(result.date, ISO), min)) {
    fault.value = 'early'
    return null
  }
  return saveDate(result.date)
}

/** Shows the month of the date. A month with no free day would be a dead end. */
function showUsableMonth(): void {
  const iso = isTooEarly(lastValidIso.value) ? props.min : lastValidIso.value
  const day = parse(iso ?? '', ISO, new Date())
  calendarMonth.value = startOfMonth(isValid(day) ? day : new Date())
}

function openCalendar(): void {
  if (props.disabled || isOpen.value) return
  showUsableMonth()
  isOpen.value = true
  void nextTick(() => {
    rootRef.value
      ?.querySelector('.date-field__panel')
      ?.scrollIntoView?.({ block: 'nearest' })
  })
}

let isQuietFocus = false
let isWindowAway = false

/** Gives the field the focus, and the calendar stays closed. */
function focus(): void {
  isQuietFocus = true
  inputRef.value?.focus()
  isQuietFocus = false
}

function handleInputFocus(): void {
  // The browser gives the focus back when the person returns to the window.
  const isReturn = isWindowAway
  isWindowAway = false
  if (!isQuietFocus && !isReturn) openCalendar()
}

function toggleCalendar(): void {
  if (isOpen.value) isOpen.value = false
  else openCalendar()
}

defineExpose({ commit, focus })

const isInside = (target: EventTarget | null): boolean =>
  target instanceof Node && rootRef.value?.contains(target) === true

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement && target.type === 'text'

function startPress(): void {
  isPressing.value = true
}

function endPress(): void {
  isPressing.value = false
}

function handleDocumentClick(event: Event): void {
  endPress()
  if (isInside(event.target)) return
  if (isOpen.value || hasTypedDate()) commit()
}

/**
 * Closes only the calendar, and the dialog around the field stays open. The field
 * has no focus after a click on a button in Safari, so the page listens for the key.
 */
function handleDocumentKeydown(event: KeyboardEvent): void {
  // A press without a click, for example of the right mouse button, ends here.
  endPress()
  if (event.key !== 'Escape' || !isOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  isOpen.value = false
  focus()
}

onMounted(() => {
  document.addEventListener('pointerdown', startPress, true)
  document.addEventListener('pointercancel', endPress, true)
  document.addEventListener('click', handleDocumentClick, true)
  document.addEventListener('keydown', handleDocumentKeydown, true)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', startPress, true)
  document.removeEventListener('pointercancel', endPress, true)
  document.removeEventListener('click', handleDocumentClick, true)
  document.removeEventListener('keydown', handleDocumentKeydown, true)
})

function handleInputKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    event.preventDefault()
    commit()
    return
  }

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    openCalendar()
    void nextTick(() => gridRef.value?.focusDay())
    return
  }

  // Tab after a typed date is done. Without a new date it goes to the calendar.
  if (event.key === 'Tab' && hasTypedDate()) commit()
}

/**
 * During a press the click decides, not the focus. Safari gives a tapped button no
 * focus, so the calendar would close before the tap reaches the day. On a phone the
 * calendar is part of the page flow, so an early close also moves the other buttons.
 *
 * A tap on another text field is different. It has arrived as soon as that field has
 * the focus, and the calendar of that field can move the page before the click. Then
 * Safari sends no click at all.
 */
function handleFocusOut(event: FocusEvent): void {
  const { relatedTarget } = event
  if (isInside(relatedTarget)) return
  if (isPressing.value && !isTextField(relatedTarget)) return
  // The element keeps its place as the active one when the person leaves the window.
  if (document.activeElement === event.target) {
    isWindowAway = true
    return
  }
  if (relatedTarget) {
    leaveField()
    return
  }
  // A new month removes the day that has the focus, and the next day gets it a
  // moment later. Only a focus that stays away leaves the field.
  window.setTimeout(() => {
    if (!isInside(document.activeElement)) leaveField()
  })
}

function leaveField(): void {
  if (isOpen.value || hasTypedDate()) commit()
}

function handleSelect(date: Date): void {
  saveDate(date)
  isOpen.value = false
  iconButtonRef.value?.focus()
}
</script>

<template>
  <div class="date-field">
    <div
      ref="rootRef"
      class="date-field__root"
      data-testid="date-field"
      @focusout="handleFocusOut"
    >
      <div
        class="date-field__surface"
        data-testid="date-field-surface"
        @click="openCalendar"
      >
        <!-- A phone keyboard would cover the calendar. A real keyboard still works. -->
        <input
          :id="props.inputId"
          ref="inputRef"
          v-model="inputValue"
          type="text"
          class="date-field__input"
          :placeholder="props.placeholder"
          :disabled="props.disabled"
          :required="props.required"
          :aria-invalid="fault !== null"
          :aria-describedby="fault ? `${props.inputId}-hint` : undefined"
          inputmode="none"
          autocomplete="off"
          spellcheck="false"
          data-testid="date-field-input"
          @input="fault = null"
          @focus="handleInputFocus"
          @keydown="handleInputKeydown"
        />

        <button
          ref="iconButtonRef"
          type="button"
          class="date-field__icon-button"
          :disabled="props.disabled"
          :aria-label="`Open the calendar for ${props.label}`"
          :aria-expanded="isOpen"
          data-testid="date-field-icon-button"
          @click.stop.prevent="toggleCalendar"
        >
          <FieldIcon name="calendar" width="16" height="16" />
        </button>
      </div>

      <p
        v-if="fault"
        :id="`${props.inputId}-hint`"
        class="date-field__hint"
        role="alert"
      >
        {{ message }}
      </p>

      <div
        v-if="isOpen"
        class="date-field__panel"
        data-testid="date-field-panel"
      >
        <MonthGrid
          ref="gridRef"
          :month="calendarMonth"
          :selected-date="lastValidIso"
          :min="props.min"
          @show-month="calendarMonth = $event"
          @select="handleSelect"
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

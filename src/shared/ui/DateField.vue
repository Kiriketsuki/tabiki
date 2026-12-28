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
    /** A person can take the date away. An empty field is then no fault. */
    optional?: boolean
    min?: string
    /** The calendar marks this day and the days up to the chosen one. */
    tripStart?: string
  }>(),
  {
    placeholder: 'for example 2 Apr 2027',
    disabled: false,
    required: false,
    optional: false,
    min: undefined,
    tripStart: undefined,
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

/** People read the words. The input keeps the ISO text for typing and for the form. */
const words = computed(() => {
  if (fault.value || hasTypedDate()) return ''
  const day = parse(lastValidIso.value, ISO, new Date())
  return isValid(day) ? format(day, 'EEE d MMM yyyy') : ''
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
  if (props.optional && inputValue.value.trim() === '') {
    inputValue.value = ''
    lastValidIso.value = ''
    fault.value = null
    emit('update:modelValue', '')
    return ''
  }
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

defineExpose({ commit, focus, hasTypedDate })

const isInside = (target: EventTarget | null): boolean =>
  target instanceof Node && rootRef.value?.contains(target) === true

const isTextField = (target: EventTarget | null): boolean =>
  target instanceof HTMLInputElement && target.type === 'text'

let pressTarget: EventTarget | null = null

function startPress(event: Event): void {
  pressTarget = event.target
}

function endPress(): void {
  pressTarget = null
}

const partOf = (target: EventTarget | null): Element | null =>
  target instanceof Element
    ? target.closest('.date-field__surface, .date-field__panel')
    : null

/**
 * A press on this field closes the calendar of the field above it. The page then
 * moves, and the click of the same tap can land on a day or beside the field.
 */
const hasMovedAway = (event: Event): boolean =>
  isInside(pressTarget) && partOf(pressTarget) !== partOf(event.target)

function handleDocumentClick(event: Event): void {
  const movedAway = hasMovedAway(event)
  endPress()
  if (movedAway) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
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
 * focus, so the calendar would close before the tap reaches the day. The calendar is
 * part of the page flow, so an early close also moves the other buttons.
 *
 * A tap on another text field is different. It has arrived as soon as that field has
 * the focus, and the calendar of that field can move the page before the click. Then
 * Safari sends no click at all.
 */
function handleFocusOut(event: FocusEvent): void {
  const { relatedTarget } = event
  if (isInside(relatedTarget)) return
  if (pressTarget && !isTextField(relatedTarget)) return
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
          :class="{ 'date-field__input--words': words }"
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
        <span
          v-if="words"
          class="date-field__words"
          aria-hidden="true"
          data-testid="date-field-words"
          >{{ words }}</span
        >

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
          <FieldIcon name="calendar" />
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
          :trip-start="props.tripStart"
          @show-month="calendarMonth = $event"
          @select="handleSelect"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.date-field,
.date-field__root {
  width: 100%;
}

/* The date and its calendar button are separate targets on the same line. */
.date-field__surface {
  display: grid;
  grid-template-columns: minmax(0, 1fr) var(--paper-hit);
  gap: var(--paper-gap);
  align-items: center;
  cursor: text;
}

.date-field__input,
.date-field__words {
  grid-area: 1 / 1;
  min-width: 0;
}

/* The words cover the ISO text until the field gets the focus. */
.date-field__words {
  overflow: clip;
  pointer-events: none;
  white-space: nowrap;
}

.date-field__surface .date-field__input--words:not(:focus) {
  color: transparent;
}

.date-field__input:focus ~ .date-field__words {
  visibility: hidden;
}

/* High contrast draws its own text colour, so the ISO text would show below. */
@media (forced-colors: active) {
  .date-field__words {
    display: none;
  }
}

.date-field__icon-button {
  display: grid;
  place-items: center;
  width: var(--paper-hit);
  height: var(--paper-hit);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  color: var(--paper-ink);
  cursor: pointer;
}

.date-field__icon-button svg {
  width: var(--paper-section);
  height: var(--paper-section);
}

/* The calendar is part of the page flow, so the dialog grows and no day is cut. */
.date-field__panel {
  margin-block-start: var(--paper-gap);
  padding-block: var(--paper-gap);
  border-block: var(--paper-line);
  border-color: var(--paper-quiet);
}

.date-field__hint {
  margin-block-start: var(--paper-unit);
  color: var(--paper-pen);
  font: var(--paper-small);
}
</style>

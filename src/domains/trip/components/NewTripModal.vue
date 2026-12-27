<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import {
  Dialog,
  DialogPanel,
  DialogTitle,
  TransitionChild,
  TransitionRoot,
} from '@headlessui/vue'
import { computed, ref, shallowRef, watch, nextTick } from 'vue'
import DeleteTripPanel from './DeleteTripPanel.vue'
import type { FullTrip } from '../models/persisted'
import { addDaysISO, daysBetweenISO } from '@/domains/itinerary/utils/date-iso'
import { localDate, phoneTimeZone } from '@/shared/clock'
import DateField from '@/shared/ui/DateField.vue'

interface NewTripSubmit {
  name: string
  start_date: string
  end_date: string
  /** Only when the person chose to move the whole plan with the dates. */
  move_by?: number
}

const props = withDefaults(
  defineProps<{
    open: boolean
    mode?: 'create' | 'edit'
    initialValues?: { name?: string; start_date?: string; end_date?: string }
    errorMessage?: string | null
    /** The trip has stops or pins, so a move of its dates needs a question. */
    hasPlan?: boolean
    trip?: FullTrip
  }>(),
  {
    mode: 'create',
    initialValues: () => ({}),
    errorMessage: null,
    hasPlan: false,
    trip: undefined,
  },
)

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'deleted'): void
  (e: 'submit', payload: NewTripSubmit): void
}>()

function todayISO(): string {
  // A new trip is real data, so a test day does not change its date.
  return localDate(new Date(), phoneTimeZone())
}

function tomorrowISO(): string {
  return addDaysISO(todayISO(), 1)
}

const name = ref('')
const startDate = ref(todayISO())
const endDate = ref(tomorrowISO())
const submitting = ref(false)
const question = shallowRef<FullTrip>()
const deleting = ref(false)
const panel = ref<InstanceType<typeof DeleteTripPanel>>()
const deleteButton = ref<HTMLButtonElement>()

const planChoice = ref<'move' | 'stay' | null>(null)
const needsChoice = ref(false)
const startField = ref<InstanceType<typeof DateField>>()
const endField = ref<InstanceType<typeof DateField>>()
const firstChoice = ref<HTMLInputElement>()

const isEditMode = computed(() => props.mode === 'edit')
const modalTitle = computed(() => (isEditMode.value ? 'Edit trip' : 'New trip'))
const modalSubtitle = computed(() =>
  isEditMode.value
    ? 'Change the name or the dates.'
    : 'Give the trip a name and dates. You can change them later.',
)
const submitLabel = computed(() => (isEditMode.value ? 'Save' : 'Create trip'))
const submittingLabel = computed(() =>
  isEditMode.value ? 'Saving…' : 'Creating…',
)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      if (props.mode === 'edit') {
        name.value = props.initialValues?.name ?? ''
        startDate.value = props.initialValues?.start_date ?? todayISO()
        endDate.value = props.initialValues?.end_date ?? tomorrowISO()
      } else {
        name.value = ''
        startDate.value = todayISO()
        endDate.value = tomorrowISO()
      }
      submitting.value = false
      question.value = undefined
      planChoice.value = null
      needsChoice.value = false
    }
  },
  { immediate: true },
)

/**
 * How far the whole trip moves, or 0 if only one end changed. A trip also moves
 * when its new dates do not touch the old ones, whatever its new length is.
 */
const movedBy = computed(() => {
  const { start_date: oldStart, end_date: oldEnd } = props.initialValues
  if (!isEditMode.value || !props.hasPlan || !oldStart || !oldEnd) return 0
  if (!startDate.value || !endDate.value) return 0
  const start = daysBetweenISO(oldStart, startDate.value)
  const isSameLength = start === daysBetweenISO(oldEnd, endDate.value)
  const isApart = startDate.value > oldEnd || endDate.value < oldStart
  return isSameLength || isApart ? start : 0
})

// An answer belongs to the dates that the person saw. A save reads the dates and
// checks the answer in one step, so the old answer must go at once and not with the
// next update of the page.
watch(
  [startDate, endDate],
  () => {
    planChoice.value = null
    needsChoice.value = false
  },
  { flush: 'sync' },
)

const moveQuestion = computed(() => {
  const count = Math.abs(movedBy.value)
  const days = count === 1 ? '1 day' : `${count} days`
  const direction = movedBy.value > 0 ? 'later' : 'earlier'
  return `Your trip moves ${days} ${direction}. What about your stops?`
})

// Re-enable the submit button when the parent reports a failure.
watch(
  () => props.errorMessage,
  (msg) => {
    if (msg) submitting.value = false
  },
)

function close(): void {
  if (submitting.value || deleting.value) return
  if (panel.value?.removed) return emit('deleted')
  if (question.value) {
    question.value = undefined
    void nextTick(() => deleteButton.value?.focus())
    return
  }
  emit('close')
}

/**
 * Reads both dates at the moment of the save, so the trip gets what the person
 * sees. A field with a wrong date shows its own message and stops the save.
 */
function readDates(): boolean {
  const start = startField.value?.commit()
  const end = endField.value?.commit(start ?? undefined)
  if (start && end) return true
  const wrongField = start ? endField.value : startField.value
  wrongField?.focus()
  return false
}

async function confirm(): Promise<void> {
  if (submitting.value || !name.value.trim() || !readDates()) return
  if (movedBy.value !== 0 && planChoice.value === null) {
    needsChoice.value = true
    await nextTick()
    firstChoice.value?.focus()
    return
  }
  submitting.value = true
  emit('submit', {
    name: name.value.trim(),
    start_date: startDate.value,
    end_date: endDate.value,
    ...(movedBy.value !== 0 && planChoice.value === 'move'
      ? { move_by: movedBy.value }
      : {}),
  })
}
</script>

<template>
  <TransitionRoot :show="open" as="template">
    <Dialog class="new-trip-modal" @close="close">
      <TransitionChild
        as="template"
        enter="nt-enter"
        enter-from="nt-enter-from"
        enter-to="nt-enter-to"
        leave="nt-leave"
        leave-from="nt-leave-from"
        leave-to="nt-leave-to"
      >
        <div class="new-trip-modal__backdrop" aria-hidden="true" />
      </TransitionChild>

      <div class="new-trip-modal__container">
        <TransitionChild
          as="template"
          enter="nt-panel-enter"
          enter-from="nt-panel-enter-from"
          enter-to="nt-panel-enter-to"
          leave="nt-panel-leave"
          leave-from="nt-panel-leave-from"
          leave-to="nt-panel-leave-to"
        >
          <DialogPanel v-if="question" class="new-trip-modal__panel">
            <DeleteTripPanel
              ref="panel"
              :trip="question"
              @busy="deleting = $event"
              @keep="close"
              @deleted="emit('deleted')"
            />
          </DialogPanel>
          <DialogPanel v-else class="new-trip-modal__panel">
            <DialogTitle class="new-trip-modal__title">{{
              modalTitle
            }}</DialogTitle>
            <p class="new-trip-modal__subtitle">{{ modalSubtitle }}</p>

            <p
              v-if="errorMessage"
              class="new-trip-modal__error"
              role="alert"
              aria-live="polite"
            >
              {{ errorMessage }}
            </p>

            <form
              class="new-trip-modal__form"
              novalidate
              @submit.prevent="confirm"
            >
              <label class="new-trip-modal__field">
                <span class="new-trip-modal__label">Name</span>
                <input
                  v-model="name"
                  type="text"
                  class="new-trip-modal__input"
                  placeholder="for example Kyoto in winter"
                  required
                  autofocus
                />
              </label>

              <div class="new-trip-modal__row">
                <!-- A label around the whole field also reads the calendar. -->
                <div class="new-trip-modal__field">
                  <label class="new-trip-modal__label" for="trip-start">
                    Start
                  </label>
                  <DateField
                    ref="startField"
                    v-model="startDate"
                    input-id="trip-start"
                    label="Start"
                    required
                  />
                </div>
                <div class="new-trip-modal__field">
                  <label class="new-trip-modal__label" for="trip-end">
                    End
                  </label>
                  <DateField
                    ref="endField"
                    v-model="endDate"
                    input-id="trip-end"
                    label="End"
                    :min="startDate"
                    required
                  />
                </div>
              </div>

              <fieldset v-if="movedBy !== 0" class="new-trip-modal__choice">
                <legend class="new-trip-modal__label">
                  {{ moveQuestion }}
                </legend>
                <label class="new-trip-modal__option">
                  <input
                    ref="firstChoice"
                    v-model="planChoice"
                    type="radio"
                    value="move"
                  />
                  <span>Move all stops with the trip</span>
                </label>
                <label class="new-trip-modal__option">
                  <input v-model="planChoice" type="radio" value="stay" />
                  <span>Keep each stop on its date</span>
                </label>
                <p
                  v-if="needsChoice && planChoice === null"
                  class="new-trip-modal__error"
                  role="alert"
                >
                  Choose what happens with your stops. Then save again.
                </p>
                <p class="new-trip-modal__hint">
                  Your bookings keep their own dates.
                </p>
              </fieldset>

              <div class="new-trip-modal__actions">
                <button
                  type="button"
                  class="new-trip-modal__btn new-trip-modal__btn--ghost"
                  :disabled="submitting"
                  @click="close"
                >
                  <FieldIcon name="close" /> Cancel
                </button>
                <button
                  type="submit"
                  class="new-trip-modal__btn new-trip-modal__btn--primary"
                  :disabled="!name.trim() || submitting"
                >
                  {{ submitting ? submittingLabel : submitLabel }}
                </button>
              </div>
            </form>
            <div v-if="isEditMode && trip" class="new-trip-modal__delete">
              <button
                ref="deleteButton"
                type="button"
                :disabled="submitting"
                @click="question = trip"
              >
                <FieldIcon name="delete" /> Delete trip
              </button>
            </div>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<!--
  Non-scoped: Headless UI Dialog renders via internal Portal at <body> end,
  outside Vue's scoped CSS reach. Scoped selectors won't match portaled DOM.
-->
<style>
.new-trip-modal {
  position: fixed;
  inset: 0;
  z-index: 1000;
}

.new-trip-modal__choice {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  border: none;
}

.new-trip-modal__option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: var(--tap-target);
  font-size: var(--text-sm);
}

.new-trip-modal__hint {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.new-trip-modal__backdrop {
  position: fixed;
  inset: 0;
  background: var(--color-scrim);
}

.new-trip-modal__container {
  position: fixed;
  inset: 0;
  display: flex;
  overflow-y: auto;
  padding: calc(16px + env(safe-area-inset-top)) 16px
    calc(16px + var(--safe-bottom));
}

.new-trip-modal__panel {
  position: relative;
  background: var(--color-card);
  color: var(--color-ink);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-paper);
  box-shadow: var(--shadow-md);
  padding: 22px 22px 18px;
  width: 100%;
  max-width: 420px;
  /* Auto margins center the panel and still let a tall panel scroll. */
  margin: auto;
  font-family: var(--font-body);
}

.new-trip-modal__delete {
  margin-top: var(--space-5);
  border-top: 1px dashed var(--color-rule);
  padding-top: var(--space-2);
}
.new-trip-modal__delete button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap-target);
  font-weight: 600;
  color: var(--color-accent-danger);
  cursor: pointer;
}
.new-trip-modal__title {
  overflow-wrap: anywhere;
  font-family: var(--font-display, Georgia, serif);
  font-size: 20px;
  font-weight: 700;
  margin: 0;
}

.new-trip-modal__subtitle {
  color: var(--color-ink-dim);
  font-size: 13px;
  margin: 4px 0 14px;
}

.new-trip-modal__form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.new-trip-modal__error {
  margin: 0 0 10px;
  padding: 8px 10px;
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-paper);
  background: color-mix(in srgb, var(--color-accent-danger) 8%, transparent);
  color: var(--color-accent-danger);
  font-size: 13px;
}

.new-trip-modal__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.new-trip-modal__label {
  font-size: 11px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-ink-dim);
}

.new-trip-modal__input {
  font: inherit;
  color: inherit;
  padding: 9px 11px;
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  background: var(--color-surface);
  min-width: 0;
}

.new-trip-modal__input:focus {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 1px;
}

.new-trip-modal__row {
  display: flex;
  gap: 10px;
}

/* The calendar is as wide as its field, so a phone needs a full row for it. */
@media (max-width: 480px) {
  .new-trip-modal__panel {
    padding-inline: 16px;
  }

  .new-trip-modal__row {
    flex-direction: column;
  }
}

.new-trip-modal__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}

.new-trip-modal__btn {
  font: inherit;
  padding: 9px 16px;
  border-radius: var(--radius-paper);
  border: 1px solid transparent;
  cursor: pointer;
  font-weight: 600;
}

.new-trip-modal__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.new-trip-modal__btn--ghost {
  background: transparent;
  border-color: var(--color-edge);
  color: var(--color-ink);
}

.new-trip-modal__btn--primary {
  background: var(--color-ink);
  color: var(--color-on-accent);
}

.nt-enter,
.nt-leave {
  transition: opacity var(--motion-panel) var(--ease-standard);
}
.nt-enter-from,
.nt-leave-to {
  opacity: 0;
}
.nt-enter-to,
.nt-leave-from {
  opacity: 1;
}

.nt-panel-enter {
  transition:
    opacity var(--motion-panel) var(--ease-standard),
    transform var(--motion-panel) var(--ease-standard);
}
.nt-panel-leave {
  transition:
    opacity var(--motion-feedback) var(--ease-standard),
    transform var(--motion-feedback) var(--ease-standard);
}
.nt-panel-enter-from,
.nt-panel-leave-to {
  opacity: 0;
  transform: translateY(8px) scale(0.98);
}
.nt-panel-enter-to,
.nt-panel-leave-from {
  opacity: 1;
  transform: translateY(0) scale(1);
}

@media (prefers-reduced-motion: reduce) {
  .nt-panel-enter,
  .nt-panel-leave {
    transition: opacity var(--motion-feedback) var(--ease-standard);
  }
  .nt-panel-enter-from,
  .nt-panel-leave-to {
    transform: none;
  }
}
</style>

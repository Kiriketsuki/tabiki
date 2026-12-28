<script setup lang="ts">
import {
  computed,
  nextTick,
  ref,
  shallowRef,
  useId,
  useTemplateRef,
  watch,
} from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { dayWords } from '@/shared/date-words'
import {
  PaperButton,
  PaperField,
  PaperMessage,
  PaperSheet,
  PaperWindow,
} from '@/shared/ui/paper'
import { useDayWords } from '../composables/use-day-words'
import { dayName } from '../utils/day-name'

const props = withDefaults(
  defineProps<{
    open: boolean
    day: PersistedDay
    /** The field that the person asked for. */
    start?: 'name' | 'note'
  }>(),
  { start: 'name' },
)
const emit = defineEmits<{ close: [] }>()

const readOnly = useTripReadOnly()
const { save, saving, error } = useDayWords()

const title = computed(() =>
  [`Day ${props.day.day_number}`, dayWords(props.day.date)]
    .filter(Boolean)
    .join(' · '),
)

/** The day as this window opened it. A save compares the saved day with it. */
const opened = shallowRef(props.day)
const name = ref('')
const note = ref('')
const asksToLeave = ref(false)
const ids = { name: useId(), note: useId() }
const stay = useTemplateRef<InstanceType<typeof PaperButton>>('stay')

const focus = (id: string) => document.getElementById(id)?.focus()

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return
    opened.value = props.day
    name.value = dayName(props.day)
    note.value = props.day.body
    asksToLeave.value = false
    error.value = null
    await nextTick()
    focus(ids[props.start])
  },
  { flush: 'post', immediate: true },
)

const isNameChanged = computed(() => name.value !== dayName(opened.value))
const isNoteChanged = computed(() => note.value !== opened.value.body)
const isChanged = computed(() => isNameChanged.value || isNoteChanged.value)

async function tryClose(): Promise<void> {
  if (saving.value) return
  // The back button of a phone closes the question first, and the words stay.
  if (asksToLeave.value) return keepWriting()
  if (readOnly.value || !isChanged.value) return emit('close')
  asksToLeave.value = true
  await nextTick()
  ;(stay.value?.$el as HTMLElement | undefined)?.focus()
}

async function keepWriting(): Promise<void> {
  asksToLeave.value = false
  await nextTick()
  focus(ids[props.start])
}

async function handleSave(): Promise<void> {
  asksToLeave.value = false
  const { title: oldName, body: oldNote } = opened.value
  // A trip file drops blank lines before a note, so a new note has none.
  // A text that the person did not change stays as it is.
  const words = {
    title: isNameChanged.value ? name.value.trim() : oldName,
    body: isNoteChanged.value ? note.value.trim() : oldNote,
  }
  if (await save(opened.value, words)) emit('close')
}
</script>

<template>
  <PaperWindow :open="open" :title="title" @close="tryClose">
    <template v-if="readOnly">
      <p v-if="dayName(day)" class="day-words__name tabiki-hand" dir="auto">
        {{ dayName(day) }}
      </p>
      <p class="day-words__note tabiki-hand" dir="auto">{{ day.body }}</p>
    </template>
    <template v-else>
      <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
      <div v-if="asksToLeave" class="day-words__ask">
        <span>Leave without saving?</span>
        <PaperButton ref="stay" @click="keepWriting">Cancel</PaperButton>
        <PaperButton class="day-words__leave" @click="emit('close')">
          Leave
        </PaperButton>
      </div>
      <PaperField
        :id="ids.name"
        v-model="name"
        label="Name of the day"
        hand
        type="text"
        dir="auto"
      />
      <div class="paper-field">
        <label :for="ids.note">Note</label>
        <textarea
          :id="ids.note"
          v-model="note"
          class="tabiki-hand"
          dir="auto"
          rows="5"
        />
      </div>
    </template>
    <template v-if="!readOnly" #actions>
      <PaperSheet class="day-words__actions">
        <PaperButton :disabled="saving" @click="tryClose">Cancel</PaperButton>
        <PaperButton
          kind="primary"
          :disabled="!isChanged"
          :busy="saving"
          @click="handleSave"
        >
          {{ saving ? 'Saving…' : 'Save' }}
        </PaperButton>
      </PaperSheet>
    </template>
  </PaperWindow>
</template>

<style scoped>
.day-words__name {
  font: var(--paper-title);
  font-family: var(--paper-hand);
  font-weight: 400;
}

.day-words__note {
  white-space: pre-wrap;
}

.day-words__ask {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-gap);
}

.day-words__ask > span {
  flex: 1;
}

/* The window supplies the side margins. Both buttons share the line. */
.day-words__actions.paper-sheet {
  flex: 1;
  padding-inline: 0;
}

.day-words__actions > .paper-button {
  grid-column: span calc(var(--paper-columns) / 2);
}

.day-words__leave {
  color: var(--paper-pen);
}
</style>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { generateItemId } from '@/lib/trkip-format/ids/generate-id'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import LeaveQuestion from '@/shared/ui/LeaveQuestion.vue'
import { PaperField } from '@/shared/ui/paper'
import { useLeaveQuestion } from '@/shared/use-leave-question'
import { previewAdd } from '../add-stop-plan'
import type { AddContext, NewStopMoment } from '../add-stop-plan'
import type { PreparedChange } from '../quick-change-plan'
import type { TodayTrip } from '../timeline'
import NewTimes from './NewTimes.vue'
import SheetProblem from './SheetProblem.vue'
import TodaySheet from './TodaySheet.vue'

const props = defineProps<{
  trip: TodayTrip
  context: AddContext
  busy: boolean
  error?: string
}>()
const emit = defineEmits<{ save: [change: PreparedChange]; close: [] }>()

const LENGTHS = [
  { value: 15, text: '15 min' },
  { value: 30, text: '30 min' },
  { value: 60, text: '1 h' },
]
const id = generateItemId('stop')
const name = ref('')
const place = ref('')
const hasPlace = ref(false)
const moment = ref<NewStopMoment>('now')
const minutes = ref(15)

const moments = computed(() => [
  { value: 'now' as const, text: 'Now' },
  ...(props.context.after
    ? [{ value: 'after' as const, text: 'After the next stop' }]
    : []),
  { value: 'any' as const, text: 'Any time' },
])
const preview = computed(() =>
  previewAdd(
    props.trip,
    {
      id,
      name: name.value,
      place: hasPlace.value ? place.value : '',
      moment: moment.value,
      minutes: minutes.value,
    },
    props.context,
  ),
)
const saveText = computed(() => {
  if (preview.value.problem) return 'Save anyway'
  return preview.value.rows.some(({ to }) => to)
    ? 'Add and save new times'
    : 'Add'
})

// The time and the length are one tap each, so only the words count.
const { asksToLeave, tryClose, stay, leave } = useLeaveQuestion({
  isChanged: () => [name, place].some((field) => field.value.trim() !== ''),
  isSaving: () => props.busy,
  close: () => emit('close'),
})

function save(): void {
  const { change, savedText } = preview.value
  if (change && savedText) emit('save', { change, savedText })
}
</script>

<template>
  <TodaySheet title="Add a stop" @close="tryClose">
    <LeaveQuestion v-if="asksToLeave" @stay="stay" @leave="leave" />
    <form @submit.prevent="save">
      <PaperField
        id="today-new-name"
        v-model="name"
        label="Name"
        type="text"
        autocomplete="off"
        maxlength="200"
      />

      <p id="today-new-when" class="today-sheet__label">When</p>
      <div class="paper-choice" role="group" aria-labelledby="today-new-when">
        <button
          v-for="{ value, text } in moments"
          :key="value"
          type="button"
          :aria-pressed="moment === value"
          @click="moment = value"
        >
          {{ text }}
        </button>
      </div>

      <p id="today-new-length" class="today-sheet__label">How long</p>
      <div class="paper-choice" role="group" aria-labelledby="today-new-length">
        <button
          v-for="{ value, text } in LENGTHS"
          :key="value"
          type="button"
          :aria-pressed="minutes === value"
          @click="minutes = value"
        >
          {{ text }}
        </button>
      </div>

      <PaperField
        v-if="hasPlace"
        id="today-new-place"
        v-model="place"
        label="Place or address"
        type="text"
        autocomplete="off"
        maxlength="200"
      />
      <button v-else type="button" class="today-more" @click="hasPlace = true">
        Add a place
        <FieldIcon name="add" />
      </button>

      <NewTimes :rows="preview.rows" />

      <div class="today-actions">
        <SheetProblem :texts="[preview.problem?.text, error]" />
        <button
          v-if="preview.solution"
          type="button"
          class="today-button today-button--main"
          :disabled="busy"
          @click="emit('save', preview.solution)"
        >
          {{ preview.solution.button }}
        </button>
        <button
          v-if="preview.problem?.kind !== 'no-room'"
          type="submit"
          class="today-button"
          :class="{ 'today-button--main': !preview.problem }"
          :disabled="busy || !preview.change"
        >
          {{ saveText }}
        </button>
        <button
          type="button"
          class="today-button"
          :class="{ 'today-button--wide': !preview.problem }"
          @click="tryClose"
        >
          Cancel
        </button>
      </div>
    </form>
  </TodaySheet>
</template>

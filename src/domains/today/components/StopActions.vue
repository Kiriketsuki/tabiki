<script setup lang="ts">
import { computed } from 'vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { StopCard } from '../today-screen'

/** What the planner asks for. The page opens the sheet or saves the change. */
export type StopAction = 'later' | 'longer' | 'skip' | 'unskip' | 'details'

const props = defineProps<{ stop: StopCard; busy: boolean }>()
const emit = defineEmits<{ act: [action: StopAction] }>()

const readOnly = useTripReadOnly()

const lacksDetails = computed(
  () => !props.stop.start || !props.stop.place.saved,
)
</script>

<template>
  <template v-if="readOnly" />
  <button
    v-else-if="stop.isSkipped"
    type="button"
    class="today-button"
    :disabled="busy"
    @click="emit('act', 'unskip')"
  >
    Put back
  </button>
  <template v-else>
    <button
      v-if="lacksDetails"
      type="button"
      class="today-button"
      aria-haspopup="dialog"
      @click="emit('act', 'details')"
    >
      Add time or place
    </button>
    <button
      v-if="stop.start"
      type="button"
      class="today-button"
      aria-haspopup="dialog"
      @click="emit('act', stop.isRunning ? 'longer' : 'later')"
    >
      <FieldIcon name="clock" />
      {{ stop.isRunning ? 'Stay longer' : 'Later' }}
    </button>
    <button
      type="button"
      class="today-button"
      :disabled="busy"
      @click="emit('act', 'skip')"
    >
      <FieldIcon name="next" />
      Skip
    </button>
  </template>
</template>

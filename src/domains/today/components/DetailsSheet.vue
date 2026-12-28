<script setup lang="ts">
import { computed, ref } from 'vue'
import { PaperField } from '@/shared/ui/paper'
import { markUnsavedWords } from '@/shared/unsaved-words'
import TimeField from '@/shared/ui/TimeField.vue'
import { detailsChange } from '../quick-change-plan'
import type { PreparedChange } from '../quick-change-plan'
import type { TodayTrip } from '../timeline'
import type { StopCard } from '../today-screen'
import SheetProblem from './SheetProblem.vue'
import TodaySheet from './TodaySheet.vue'

const props = defineProps<{
  trip: TodayTrip
  stop: StopCard
  busy: boolean
  error?: string
}>()
const emit = defineEmits<{ save: [change: PreparedChange]; close: [] }>()

const time = ref(props.stop.start ?? '')
const place = ref('')
markUnsavedWords(
  () => time.value !== (props.stop.start ?? '') || place.value !== '',
)
const change = computed(() =>
  detailsChange(props.trip, props.stop.id, {
    time: time.value === props.stop.start ? '' : time.value,
    place: place.value,
  }),
)
</script>

<template>
  <TodaySheet :title="stop.name" @close="emit('close')">
    <form @submit.prevent="change && emit('save', change)">
      <TimeField
        v-if="!stop.start"
        v-model="time"
        input-id="today-time"
        label="Time"
      />
      <PaperField
        v-if="!stop.place.saved"
        id="today-place"
        v-model="place"
        label="Place or address"
        type="text"
        autocomplete="off"
        maxlength="200"
      />
      <div class="paper-actions paper-actions--sticky">
        <SheetProblem :texts="[error]" />
        <button type="button" class="today-button" @click="emit('close')">
          Cancel
        </button>
        <button
          type="submit"
          class="today-button today-button--main"
          :disabled="busy || !change"
        >
          Save
        </button>
      </div>
    </form>
  </TodaySheet>
</template>

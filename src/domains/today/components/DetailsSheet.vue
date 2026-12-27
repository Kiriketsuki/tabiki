<script setup lang="ts">
import { computed, ref } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { detailsChange } from '../quick-change-plan'
import type { PreparedChange } from '../quick-change-plan'
import type { TodayTrip } from '../timeline'
import type { StopCard } from '../today-screen'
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
      <template v-if="!stop.start">
        <label class="today-sheet__label" for="today-time">Time</label>
        <input id="today-time" v-model="time" class="today-field" type="time" />
      </template>
      <template v-if="!stop.place.saved">
        <label class="today-sheet__label" for="today-place">
          Place or address
        </label>
        <input
          id="today-place"
          v-model="place"
          class="today-field"
          type="text"
          autocomplete="off"
          maxlength="200"
        />
      </template>
      <p v-if="error" class="today-problem" role="alert">
        <FieldIcon name="warning" />
        <span>{{ error }}</span>
      </p>
      <div class="today-actions">
        <button
          type="submit"
          class="today-button today-button--main"
          :disabled="busy || !change"
        >
          Save
        </button>
        <button
          type="button"
          class="today-button today-button--wide"
          @click="emit('close')"
        >
          Cancel
        </button>
      </div>
    </form>
  </TodaySheet>
</template>

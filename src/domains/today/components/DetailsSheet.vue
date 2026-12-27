<script setup lang="ts">
import { computed, ref } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperField } from '@/shared/ui/paper'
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
      <PaperField
        v-if="!stop.start"
        id="today-time"
        v-model="time"
        label="Time"
        type="time"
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

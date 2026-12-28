<script setup lang="ts">
import { computed } from 'vue'
import { PaperRow } from '@/shared/ui/paper'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { dayName } from '../utils/day-name'
import { stopsInOrder } from '../utils/stop-order'
import { dayWords } from '@/shared/date-words'

const props = defineProps<{
  day: PersistedDay
  items: readonly PersistedItem[]
  isToday?: boolean
}>()

const emit = defineEmits<{
  toggle: []
}>()

const label = computed(() => `Day ${props.day.day_number}`)
const name = computed(() => dayName(props.day))
const firstTime = computed(
  () => stopsInOrder(props.items).at(0)?.time_start || undefined,
)
const count = computed(
  () => `${props.items.length} ${props.items.length === 1 ? 'stop' : 'stops'}`,
)
</script>

<template>
  <div class="paper-row-line">
    <PaperRow
      hand
      :label="label"
      :detail="dayWords(day.date)"
      :name="name"
      :time="firstTime"
      :meta="count"
      :data-day-id="day.id"
      :aria-current="isToday ? 'date' : undefined"
      aria-expanded="false"
      data-day-toggle
      @click="emit('toggle')"
    />
  </div>
</template>

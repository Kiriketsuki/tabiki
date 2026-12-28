<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import type { TicketRequest } from '../open-ticket'
import type { StopCard } from '../today-screen'
import BookingLine from './BookingLine.vue'
import MapsButton from './MapsButton.vue'
import StopActions from './StopActions.vue'
import type { StopAction } from './StopActions.vue'
import SheetProblem from './SheetProblem.vue'
import TodaySheet from './TodaySheet.vue'

defineProps<{ stop: StopCard; slug: string; busy: boolean; error?: string }>()
const emit = defineEmits<{
  openTicket: [request: TicketRequest]
  close: []
  act: [action: StopAction]
  fix: [isFixed: boolean]
}>()

const readOnly = useTripReadOnly()
</script>

<template>
  <TodaySheet :title="stop.name" @close="emit('close')">
    <p class="today-sheet__time">
      {{ stop.start ?? 'Any time' }}
      <template v-if="stop.end">to {{ stop.end }}</template>
    </p>
    <p v-if="stop.place.text" class="today-place">
      <bdi>{{ stop.place.text }}</bdi>
    </p>
    <p v-else-if="!stop.place.saved" class="today-place">No place saved.</p>
    <p v-if="stop.flight" class="today-flight">
      <bdi>{{ stop.flight }}</bdi>
    </p>
    <BookingLine
      v-if="stop.booking"
      :booking="stop.booking"
      :stop-id="stop.id"
      :slug="slug"
      @open-ticket="emit('openTicket', $event)"
    />
    <button
      v-if="!readOnly && stop.hasItem && stop.start && !stop.isSkipped"
      type="button"
      class="today-switch"
      role="switch"
      :aria-checked="stop.isFixed"
      :disabled="busy"
      @click="emit('fix', !stop.isFixed)"
    >
      <span>
        Fixed time
        <span class="today-switch__hint">
          {{
            stop.isFixed
              ? 'The app never moves this stop by itself.'
              : 'The app can move this stop after a delay.'
          }}
        </span>
      </span>
      <span class="today-switch__state">{{ stop.isFixed ? 'On' : 'Off' }}</span>
    </button>
    <div class="today-actions paper-actions--sticky">
      <SheetProblem :texts="[error]" />
      <MapsButton :stop="stop" />
      <StopActions
        v-if="stop.hasItem"
        :stop="stop"
        :busy="busy"
        @act="emit('act', $event)"
      />
    </div>
  </TodaySheet>
</template>

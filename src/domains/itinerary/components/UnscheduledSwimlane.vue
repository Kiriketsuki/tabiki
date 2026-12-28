<script setup lang="ts">
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { ref } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

const props = withDefaults(
  defineProps<{
    pins: readonly PersistedPin[]
    days: readonly PersistedDay[]
    assigningPinId?: string | null
  }>(),
  {
    assigningPinId: null,
  },
)

const readOnly = useTripReadOnly()

const emit = defineEmits<{
  (e: 'assign', payload: { pin: PersistedPin; dayId: string }): void
}>()

const draggingPinId = ref<string | null>(null)

function pinLabel(pin: PersistedPin, index: number): string {
  return (
    pin.location.name?.trim() ||
    pin.location.address?.trim() ||
    `Place ${index + 1}`
  )
}

function handleAssign(pin: PersistedPin, dayId: string): void {
  if (props.assigningPinId !== null) {
    return
  }

  emit('assign', { pin, dayId })
}

function handleDragStart(pinId: string, event: DragEvent): void {
  draggingPinId.value = pinId
  event.dataTransfer?.setData('text/plain', pinId)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
  }
}

function handleDragEnd(): void {
  draggingPinId.value = null
}

function handleDrop(dayId: string, event: DragEvent): void {
  const pinId = event.dataTransfer?.getData('text/plain')
  const pin = props.pins.find((candidate) => candidate.id === pinId)
  draggingPinId.value = null

  if (!pin || props.assigningPinId !== null) {
    return
  }

  emit('assign', { pin, dayId })
}
</script>

<template>
  <section
    v-if="pins.length > 0"
    class="unscheduled-swimlane"
    data-unscheduled-swimlane
  >
    <header class="unscheduled-swimlane__header">
      <div>
        <p v-if="!readOnly" class="unscheduled-swimlane__eyebrow">
          Without a day
        </p>
        <h2 class="unscheduled-swimlane__title">
          {{
            readOnly ? 'Places without a day' : 'Choose a day for these places'
          }}
        </h2>
      </div>
      <p class="unscheduled-swimlane__count">
        {{ pins.length }} {{ pins.length === 1 ? 'place' : 'places' }}
      </p>
    </header>

    <div class="unscheduled-swimlane__rows">
      <article
        v-for="(pin, index) in pins"
        :key="pin.id"
        class="unscheduled-swimlane__row"
        :class="{
          'unscheduled-swimlane__row--dragging': draggingPinId === pin.id,
        }"
        :data-pin-id="pin.id"
        :draggable="!readOnly"
        @dragstart="handleDragStart(pin.id, $event)"
        @dragend="handleDragEnd"
      >
        <div class="unscheduled-swimlane__row-copy">
          <p class="unscheduled-swimlane__row-title">
            {{ pinLabel(pin, index) }}
          </p>
          <p v-if="pin.location.address" class="unscheduled-swimlane__row-meta">
            {{ pin.location.address }}
          </p>
        </div>

        <div v-if="!readOnly" class="unscheduled-swimlane__targets">
          <button
            v-for="day in days"
            :key="`${pin.id}-${day.id}`"
            type="button"
            class="unscheduled-swimlane__day-chip"
            :class="{
              'unscheduled-swimlane__day-chip--drop-target':
                draggingPinId !== null,
            }"
            :disabled="assigningPinId === pin.id"
            :data-day-id="day.id"
            @click="handleAssign(pin, day.id)"
            @dragover.prevent
            @drop.prevent="handleDrop(day.id, $event)"
          >
            Day {{ day.day_number }}
          </button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.unscheduled-swimlane {
  padding-block: var(--paper-gap) var(--paper-margin);
  border-block-end: var(--paper-line);
}

.unscheduled-swimlane__header {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: var(--paper-gap);
}

.unscheduled-swimlane__eyebrow,
.unscheduled-swimlane__count,
.unscheduled-swimlane__row-meta {
  color: var(--paper-quiet);
  font: var(--paper-small);
}

.unscheduled-swimlane__count {
  flex: none;
}

.unscheduled-swimlane__title,
.unscheduled-swimlane__row-title {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.unscheduled-swimlane__row {
  display: grid;
  gap: var(--paper-gap);
  padding-block: var(--paper-gap);
}

.unscheduled-swimlane__row + .unscheduled-swimlane__row {
  border-block-start: var(--paper-line);
}

.unscheduled-swimlane__row--dragging {
  opacity: 0.72;
}

.unscheduled-swimlane__targets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
}

.unscheduled-swimlane__day-chip {
  min-height: var(--paper-hit);
  padding-inline: var(--paper-gap);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
  font: var(--paper-text);
  cursor: pointer;
}

.unscheduled-swimlane__day-chip--drop-target {
  border-color: var(--paper-pen);
  color: var(--paper-pen);
}
</style>

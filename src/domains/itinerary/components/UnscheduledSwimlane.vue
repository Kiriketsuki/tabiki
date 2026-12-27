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
    `Pinned place ${index + 1}`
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
          Unscheduled
        </p>
        <h2 class="unscheduled-swimlane__title">
          {{
            readOnly ? 'Places without a day' : 'Assign your map drops to a day'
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
  display: grid;
  gap: 12px;
  margin: 0 12px;
  padding: 12px;
  border: 1px dashed var(--color-accent-info);
  border-radius: var(--radius-paper);
  background: color-mix(
    in srgb,
    var(--color-accent-info) 6%,
    var(--color-surface)
  );
}

.unscheduled-swimlane__header {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 12px;
}

.unscheduled-swimlane__eyebrow {
  margin: 0 0 4px;
  font-size: var(--text-xs);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--color-accent-info);
}

.unscheduled-swimlane__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: var(--text-lg);
  color: var(--color-ink);
}

.unscheduled-swimlane__count {
  margin: 0;
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-pencil);
}

.unscheduled-swimlane__rows {
  display: grid;
  gap: 10px;
}

.unscheduled-swimlane__row {
  display: grid;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  background: var(--color-surface);
  box-shadow: var(--shadow-sm);
}

.unscheduled-swimlane__row--dragging {
  opacity: 0.72;
}

.unscheduled-swimlane__row-copy {
  display: grid;
  gap: 4px;
}

.unscheduled-swimlane__row-title {
  margin: 0;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-ink);
}

.unscheduled-swimlane__row-meta {
  margin: 0;
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}

.unscheduled-swimlane__targets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.unscheduled-swimlane__day-chip {
  min-height: var(--tap-target);
  padding: 6px 10px;
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-ink);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  cursor: pointer;
  transition:
    border-color var(--motion-feedback) var(--ease-standard),
    background var(--motion-feedback) var(--ease-standard),
    color var(--motion-feedback) var(--ease-standard);
}

.unscheduled-swimlane__day-chip:hover:not(:disabled),
.unscheduled-swimlane__day-chip--drop-target {
  border-color: var(--color-accent-primary);
  color: var(--color-accent-primary);
}

.unscheduled-swimlane__day-chip:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}
</style>

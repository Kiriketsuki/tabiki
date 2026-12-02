<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

const props = defineProps<{
  trip: PersistedTrip
}>()

const emit = defineEmits<{
  click: []
}>()

function formatDateRange(start: string, end: string): string {
  const startDate = new Date(start + 'T00:00:00')
  const endDate = new Date(end + 'T00:00:00')

  const startMonth = startDate.toLocaleString('en-US', { month: 'short' })
  const endMonth = endDate.toLocaleString('en-US', { month: 'short' })
  const endYear = endDate.getFullYear()

  return `${startMonth} ${startDate.getDate()} \u2013 ${endMonth} ${endDate.getDate()}, ${endYear}`
}
</script>

<template>
  <button type="button" class="trip-card-compact" @click="emit('click')">
    <span class="trip-card-compact__name">
      {{ props.trip.name }}
    </span>

    <span class="trip-card-compact__dates">
      {{ formatDateRange(props.trip.start_date, props.trip.end_date) }}
    </span>

    <span class="trip-card-compact__status" :data-status="props.trip.status">
      <FieldIcon
        :name="
          props.trip.status === 'completed'
            ? 'check'
            : props.trip.status === 'active'
              ? 'active'
              : 'journal'
        "
      />
      {{ props.trip.status }}
    </span>
  </button>
</template>

<style scoped>
.trip-card-compact {
  display: flex;
  width: 100%;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-4);
  text-align: left;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  font-family: var(--font-body);
  color: var(--color-ink);
  cursor: pointer;
  transition:
    box-shadow var(--motion-feedback) var(--ease-standard),
    border-color var(--motion-feedback) var(--ease-standard);
}

.trip-card-compact:hover {
  box-shadow: var(--shadow-sm);
  border-color: var(--color-accent-primary);
}

.trip-card-compact:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.trip-card-compact__name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-display);
  font-weight: 700;
  color: var(--color-ink);
}

.trip-card-compact__dates {
  flex-shrink: 0;
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-pencil);
}

.trip-card-compact__status {
  flex-shrink: 0;
  text-transform: capitalize;
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  color: var(--color-ink-dim);
  background-color: var(--color-bg);
}

.trip-card-compact__status[data-status='planning'] {
  color: var(--color-accent-info);
  border-color: var(--color-accent-info);
}

.trip-card-compact__status[data-status='active'] {
  color: var(--color-accent-success);
  border-color: var(--color-accent-success);
}

.trip-card-compact__status[data-status='completed'] {
  color: var(--color-ink-dim);
  border-color: var(--color-border);
}
</style>

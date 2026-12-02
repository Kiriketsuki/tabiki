<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'

const props = defineProps<{
  trip: PersistedTrip
  countryCode?: string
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

function countryCodeToFlag(code: string): string {
  return [...code.toUpperCase()]
    .map((char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65))
    .join('')
}
</script>

<template>
  <button type="button" class="trip-card-cover" @click="emit('click')">
    <div class="trip-card-cover__header">
      <h3 class="trip-card-cover__title">
        {{ props.trip.name }}
      </h3>
      <span
        v-if="props.countryCode"
        class="trip-card-cover__flag"
        aria-hidden="true"
      >
        {{ countryCodeToFlag(props.countryCode) }}
      </span>
    </div>

    <div class="trip-card-cover__meta">
      <span class="trip-card-cover__dates">
        {{ formatDateRange(props.trip.start_date, props.trip.end_date) }}
      </span>

      <span class="trip-card-cover__status" :data-status="props.trip.status">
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
    </div>
  </button>
</template>

<style scoped>
.trip-card-cover {
  width: 100%;
  overflow: hidden;
  text-align: left;
  background-color: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  box-shadow: var(--shadow-sm);
  font-family: var(--font-body);
  color: var(--color-ink);
  cursor: pointer;
  transition:
    box-shadow var(--motion-feedback) var(--ease-standard),
    border-color var(--motion-feedback) var(--ease-standard);
}

.trip-card-cover:hover {
  box-shadow: var(--shadow-md);
  border-color: var(--color-accent-primary);
}

.trip-card-cover:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.trip-card-cover__header {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 120px;
  padding: var(--space-4) var(--space-4) var(--space-3);
  background-color: var(--color-bg);
  border-bottom: 1px dashed var(--color-rule);
}

.trip-card-cover__title {
  font-family: var(--font-display);
  font-size: var(--text-lg);
  font-weight: 700;
  color: var(--color-ink);
  margin: 0;
  line-height: 1.25;
}

.trip-card-cover__flag {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
  font-size: var(--text-2xl);
  line-height: 1;
}

.trip-card-cover__meta {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
}

.trip-card-cover__dates {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
  color: var(--color-pencil);
}

.trip-card-cover__status {
  text-transform: capitalize;
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-border);
  color: var(--color-ink-dim);
  background-color: var(--color-bg);
}

.trip-card-cover__status[data-status='planning'] {
  color: var(--color-accent-info);
  border-color: var(--color-accent-info);
}

.trip-card-cover__status[data-status='active'] {
  color: var(--color-accent-success);
  border-color: var(--color-accent-success);
}

.trip-card-cover__status[data-status='completed'] {
  color: var(--color-ink-dim);
  border-color: var(--color-border);
}
</style>

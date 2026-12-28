<script setup lang="ts">
import { computed } from 'vue'
import type { PersistedBooking } from '@/domains/booking/models/persisted'

const props = defineProps<{ booking: PersistedBooking }>()

// The planner sees these in the form. A viewer has no form.
const LABELS: Readonly<Record<string, string>> = {
  departure_terminal: 'Departure terminal',
  arrival_terminal: 'Arrival terminal',
  seat: 'Seat',
  address: 'Address',
  special_instructions: 'Good to know',
}

const facts = computed(() => {
  const details = props.booking.details as unknown as Record<string, unknown>
  const custom = (details['custom_fields'] ?? {}) as Record<string, unknown>
  const known = Object.entries(LABELS).map(
    ([key, label]) => [label, details[key]] as const,
  )
  return [
    ...known,
    ...Object.entries(custom),
    ['Notes', props.booking.notes] as const,
  ].flatMap(([label, value]) =>
    typeof value === 'string' && value !== '' ? [{ label, value }] : [],
  )
})
</script>

<template>
  <dl v-if="facts.length > 0" class="booking-facts">
    <div v-for="{ label, value } in facts" :key="label">
      <dt>{{ label }}</dt>
      <dd :class="{ 'tabiki-hand': label === 'Notes' }">{{ value }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.booking-facts {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(calc(var(--paper-hit) * 3), 1fr)
  );
  gap: var(--paper-gap);
}

.booking-facts > div {
  min-inline-size: 0;
  border-block-end: var(--paper-line);
  border-color: var(--paper-rule);
  padding-block-end: var(--paper-unit);
  overflow-wrap: anywhere;
}

.booking-facts dt {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

dd {
  white-space: pre-line;
}
</style>

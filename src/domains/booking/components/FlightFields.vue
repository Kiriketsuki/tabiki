<script setup lang="ts">
import type { FlightDetails } from '@/domains/booking/models/booking-types'

const props = defineProps<{
  modelValue: FlightDetails
}>()

const emit = defineEmits<{
  'update:modelValue': [value: FlightDetails]
}>()

function update<K extends keyof FlightDetails>(
  key: K,
  value: FlightDetails[K],
): void {
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: value,
  })
}
</script>

<template>
  <div class="grid gap-3 md:grid-cols-2">
    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Airline</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.airline"
        @input="update('airline', ($event.target as HTMLInputElement).value)"
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Flight Number</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.flight_number"
        @input="
          update('flight_number', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Departure Time</span>
      <input
        type="datetime-local"
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.departure_time"
        @input="
          update('departure_time', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Arrival Time</span>
      <input
        type="datetime-local"
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.arrival_time"
        @input="
          update('arrival_time', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Departure Terminal</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.departure_terminal ?? ''"
        @input="
          update(
            'departure_terminal',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Arrival Terminal</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.arrival_terminal ?? ''"
        @input="
          update(
            'arrival_terminal',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Seat</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.seat ?? ''"
        @input="
          update('seat', ($event.target as HTMLInputElement).value || undefined)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-ink">Cabin Class</span>
      <input
        class="w-full rounded-xl border border-ink-dim px-3 py-2 text-sm"
        :value="modelValue.cabin_class ?? ''"
        @input="
          update(
            'cabin_class',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>
  </div>
</template>

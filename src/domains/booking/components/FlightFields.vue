<script setup lang="ts">
import { PaperField } from '@/shared/ui/paper'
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
  <div class="booking-stack">
    <div class="booking-pair">
      <PaperField
        label="Airline"
        :model-value="modelValue.airline"
        @update:model-value="update('airline', String($event))"
      />
      <PaperField
        label="Flight number"
        :model-value="modelValue.flight_number"
        @update:model-value="update('flight_number', String($event))"
      />
    </div>
    <div class="booking-pair booking-pair--wide">
      <PaperField
        label="Departure time"
        type="datetime-local"
        :model-value="modelValue.departure_time"
        @update:model-value="update('departure_time', String($event))"
      />
      <PaperField
        label="Arrival time"
        type="datetime-local"
        :model-value="modelValue.arrival_time"
        @update:model-value="update('arrival_time', String($event))"
      />
    </div>
    <div class="booking-pair">
      <PaperField
        label="Departure terminal"
        :model-value="String(modelValue.departure_terminal ?? '')"
        @update:model-value="
          update('departure_terminal', String($event) || undefined)
        "
      />
      <PaperField
        label="Arrival terminal"
        :model-value="String(modelValue.arrival_terminal ?? '')"
        @update:model-value="
          update('arrival_terminal', String($event) || undefined)
        "
      />
    </div>
    <div class="booking-pair">
      <PaperField
        label="Seat"
        :model-value="String(modelValue.seat ?? '')"
        @update:model-value="update('seat', String($event) || undefined)"
      />
      <PaperField
        label="Class"
        :model-value="String(modelValue.cabin_class ?? '')"
        @update:model-value="update('cabin_class', String($event) || undefined)"
      />
    </div>
  </div>
</template>

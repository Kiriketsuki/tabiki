<script setup lang="ts">
import BookingDateTime from './BookingDateTime.vue'
import { PaperField } from '@/shared/ui/paper'
import type { RestaurantDetails } from '@/domains/booking/models/booking-types'

const props = defineProps<{
  modelValue: RestaurantDetails
}>()

const emit = defineEmits<{
  'update:modelValue': [value: RestaurantDetails]
}>()

function update<K extends keyof RestaurantDetails>(
  key: K,
  value: RestaurantDetails[K],
): void {
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: value,
  })
}
</script>

<template>
  <div class="booking-stack">
    <PaperField
      label="Name of the restaurant"
      :model-value="modelValue.restaurant_name"
      @update:model-value="update('restaurant_name', String($event))"
    />
    <BookingDateTime
      label="Date"
      time-label="Time"
      :model-value="modelValue.reservation_time"
      @update:model-value="update('reservation_time', $event)"
    />
    <PaperField
      label="Number of people"
      type="number"
      min="1"
      inputmode="numeric"
      :model-value="String(modelValue.party_size ?? '')"
      @update:model-value="update('party_size', Number($event) || 1)"
    />
    <div class="paper-field">
      <label for="booking-dietary-notes">Food wishes</label>
      <textarea
        id="booking-dietary-notes"
        rows="2"
        :value="modelValue.dietary_notes ?? ''"
        @input="
          update(
            'dietary_notes',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import TimeField from '@/shared/ui/TimeField.vue'
import { PaperField } from '@/shared/ui/paper'
import { isOddTime } from '@/domains/booking/services/booking-moments'
import type { HotelDetails } from '@/domains/booking/models/booking-types'

const props = defineProps<{
  modelValue: HotelDetails
}>()

const emit = defineEmits<{
  'update:modelValue': [value: HotelDetails]
}>()

function update<K extends keyof HotelDetails>(
  key: K,
  value: HotelDetails[K],
): void {
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: value,
  })
}

const hasOddTime = [
  props.modelValue.check_in_time,
  props.modelValue.check_out_time,
].some(isOddTime)

/** What is no text and no number is no time that Tabiki knows. */
const timeText = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : ''
</script>

<template>
  <div class="booking-stack">
    <PaperField
      label="Name of the hotel"
      :model-value="modelValue.property_name"
      @update:model-value="update('property_name', String($event))"
    />
    <!-- The form shows a time of a clock beside its date. -->
    <div v-if="hasOddTime" class="booking-pair">
      <TimeField
        input-id="booking-check-in-time"
        label="Check-in time"
        :model-value="timeText(modelValue.check_in_time)"
        @update:model-value="update('check_in_time', $event || undefined)"
      />
      <TimeField
        input-id="booking-check-out-time"
        label="Check-out time"
        :model-value="timeText(modelValue.check_out_time)"
        @update:model-value="update('check_out_time', $event || undefined)"
      />
    </div>
    <div class="booking-pair">
      <PaperField
        label="Room type"
        :model-value="String(modelValue.room_type ?? '')"
        @update:model-value="update('room_type', String($event) || undefined)"
      />
      <PaperField
        label="Phone"
        :model-value="String(modelValue.phone ?? '')"
        @update:model-value="update('phone', String($event) || undefined)"
      />
    </div>
    <div class="paper-field">
      <label for="booking-address">Address</label>
      <textarea
        id="booking-address"
        rows="2"
        :value="modelValue.address ?? ''"
        @input="
          update(
            'address',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </div>
  </div>
</template>

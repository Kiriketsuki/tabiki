<script setup lang="ts">
import { PaperField } from '@/shared/ui/paper'
import type { ActivityDetails } from '@/domains/booking/models/booking-types'

const props = defineProps<{
  modelValue: ActivityDetails
}>()

const emit = defineEmits<{
  'update:modelValue': [value: ActivityDetails]
}>()

function update<K extends keyof ActivityDetails>(
  key: K,
  value: ActivityDetails[K],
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
      label="Place"
      :model-value="modelValue.venue"
      @update:model-value="update('venue', String($event))"
    />
    <div class="booking-pair">
      <PaperField
        label="Entry time"
        :model-value="String(modelValue.time_slot ?? '')"
        @update:model-value="update('time_slot', String($event) || undefined)"
      />
      <PaperField
        label="Number of tickets"
        type="number"
        min="1"
        inputmode="numeric"
        :model-value="String(modelValue.ticket_count ?? '')"
        @update:model-value="
          update('ticket_count', Number($event) || undefined)
        "
      />
    </div>
    <div class="paper-field">
      <label for="booking-special-instructions">Good to know</label>
      <textarea
        id="booking-special-instructions"
        rows="2"
        :value="modelValue.special_instructions ?? ''"
        @input="
          update(
            'special_instructions',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </div>
  </div>
</template>

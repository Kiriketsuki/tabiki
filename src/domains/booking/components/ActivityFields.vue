<script setup lang="ts">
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
  <div class="grid gap-3 md:grid-cols-2">
    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700">Venue</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.venue"
        @input="update('venue', ($event.target as HTMLInputElement).value)"
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Time Slot</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.time_slot ?? ''"
        @input="
          update(
            'time_slot',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Ticket Count</span>
      <input
        type="number"
        min="1"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.ticket_count ?? ''"
        @input="
          update(
            'ticket_count',
            Number(($event.target as HTMLInputElement).value) || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700"
        >Special Instructions</span
      >
      <textarea
        rows="2"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.special_instructions ?? ''"
        @input="
          update(
            'special_instructions',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </label>
  </div>
</template>

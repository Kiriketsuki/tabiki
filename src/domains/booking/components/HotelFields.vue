<script setup lang="ts">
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
</script>

<template>
  <div class="grid gap-3 md:grid-cols-2">
    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700">Property Name</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.property_name"
        @input="
          update('property_name', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Check-in Time</span>
      <input
        type="time"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.check_in_time ?? ''"
        @input="
          update(
            'check_in_time',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Check-out Time</span>
      <input
        type="time"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.check_out_time ?? ''"
        @input="
          update(
            'check_out_time',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Room Type</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.room_type ?? ''"
        @input="
          update(
            'room_type',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Phone</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.phone ?? ''"
        @input="
          update(
            'phone',
            ($event.target as HTMLInputElement).value || undefined,
          )
        "
      />
    </label>

    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700">Address</span>
      <textarea
        rows="2"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.address ?? ''"
        @input="
          update(
            'address',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </label>
  </div>
</template>

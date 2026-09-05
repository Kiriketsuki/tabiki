<script setup lang="ts">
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
  <div class="grid gap-3 md:grid-cols-2">
    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700">Restaurant Name</span>
      <input
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.restaurant_name"
        @input="
          update('restaurant_name', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Reservation Time</span>
      <input
        type="datetime-local"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.reservation_time"
        @input="
          update('reservation_time', ($event.target as HTMLInputElement).value)
        "
      />
    </label>

    <label class="space-y-1">
      <span class="text-sm font-medium text-slate-700">Party Size</span>
      <input
        type="number"
        min="1"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.party_size"
        @input="
          update(
            'party_size',
            Number(($event.target as HTMLInputElement).value) || 1,
          )
        "
      />
    </label>

    <label class="space-y-1 md:col-span-2">
      <span class="text-sm font-medium text-slate-700">Dietary Notes</span>
      <textarea
        rows="2"
        class="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
        :value="modelValue.dietary_notes ?? ''"
        @input="
          update(
            'dietary_notes',
            ($event.target as HTMLTextAreaElement).value || undefined,
          )
        "
      />
    </label>
  </div>
</template>

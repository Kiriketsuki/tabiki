<script setup lang="ts">
import type { PersistedTrip } from '@/domains/trip/models/persisted'

const props = defineProps<{
  trip: PersistedTrip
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

const statusStyles: Record<string, string> = {
  planning: 'bg-indigo-100 text-indigo-700',
  active: 'bg-green-100 text-green-700',
  completed: 'bg-gray-100 text-gray-600',
}
</script>

<template>
  <button
    type="button"
    class="flex w-full items-center gap-4 rounded-lg border border-gray-200 bg-white px-4 py-3 text-left transition hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-500"
    @click="emit('click')"
  >
    <span class="min-w-0 flex-1 truncate font-bold text-gray-900">
      {{ props.trip.name }}
    </span>

    <span class="shrink-0 text-sm text-gray-500">
      {{ formatDateRange(props.trip.start_date, props.trip.end_date) }}
    </span>

    <span
      class="shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
      :class="statusStyles[props.trip.status] ?? 'bg-gray-100 text-gray-600'"
    >
      {{ props.trip.status }}
    </span>
  </button>
</template>

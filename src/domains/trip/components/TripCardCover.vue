<script setup lang="ts">
import type { PersistedTrip } from '@/domains/trip/models/persisted'

const props = defineProps<{
  trip: PersistedTrip
  countryCode?: string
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

function countryCodeToFlag(code: string): string {
  return [...code.toUpperCase()]
    .map((char) => String.fromCodePoint(0x1f1e6 + char.charCodeAt(0) - 65))
    .join('')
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
    class="w-full overflow-hidden rounded-xl border border-gray-200 bg-white text-left shadow-sm transition hover:shadow-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
    @click="emit('click')"
  >
    <div
      class="relative flex min-h-[120px] items-end bg-gradient-to-br from-indigo-500 to-purple-600 px-4 pb-3"
    >
      <h3 class="text-lg font-bold text-white drop-shadow">
        {{ props.trip.name }}
      </h3>
      <span
        v-if="props.countryCode"
        class="absolute right-3 top-3 text-2xl"
      >
        {{ countryCodeToFlag(props.countryCode) }}
      </span>
    </div>

    <div class="flex items-center gap-3 px-4 py-3">
      <span class="text-sm text-gray-500">
        {{ formatDateRange(props.trip.start_date, props.trip.end_date) }}
      </span>

      <span
        class="rounded-full px-2.5 py-0.5 text-xs font-medium capitalize"
        :class="statusStyles[props.trip.status] ?? 'bg-gray-100 text-gray-600'"
      >
        {{ props.trip.status }}
      </span>
    </div>
  </button>
</template>

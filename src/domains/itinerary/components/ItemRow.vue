<script setup lang="ts">
import { computed } from 'vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ItemType } from '@/lib/trkip-format/types/day'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'

const props = defineProps<{
  item: PersistedItem
}>()
const context = useTripContextStore()

const emit = defineEmits<{
  select: [item: PersistedItem]
}>()

const linkedBookingCount = computed(
  () => context.bookingLinksByItemId.get(props.item.id)?.length ?? 0,
)

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h > 0 && m > 0) return `${h}h ${m}m`
  if (h > 0) return `${h}h`
  return `${m}m`
}

function dotColor(type: ItemType): string | null {
  switch (type) {
    case 'transport':
    case 'activity':
      return '#7c6af7'
    case 'stay':
      return '#52c4a0'
    case 'meal':
      return '#e86d6d'
    default:
      return null
  }
}
</script>

<template>
  <div
    class="flex items-center gap-3 py-2 px-1 cursor-pointer hover:bg-gray-50 transition-colors"
    :class="{ 'opacity-50': !props.item.time_start }"
    :data-item-id="props.item.id"
    @click="emit('select', props.item)"
  >
    <span class="w-16 flex-shrink-0 text-sm text-gray-500 tabular-nums">
      {{ props.item.time_start ?? '—' }}
    </span>

    <span
      class="w-3 h-3 rounded-full flex-shrink-0"
      :class="{ 'bg-gray-400': !dotColor(props.item.type) }"
      :style="
        dotColor(props.item.type)
          ? { backgroundColor: dotColor(props.item.type)! }
          : undefined
      "
    />

    <div class="flex-1 min-w-0">
      <span class="text-sm text-gray-900">{{ props.item.name }}</span>
      <span
        v-if="props.item.duration"
        class="ml-2 inline-block rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500"
      >
        {{ formatDuration(props.item.duration) }}
      </span>
      <span
        v-if="linkedBookingCount > 0"
        class="ml-2 inline-block rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
      >
        {{ linkedBookingCount }} booking{{
          linkedBookingCount === 1 ? '' : 's'
        }}
      </span>
    </div>
  </div>
</template>

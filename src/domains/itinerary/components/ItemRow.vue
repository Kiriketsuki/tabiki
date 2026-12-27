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
  <button
    type="button"
    class="flex w-full items-center gap-3 py-2 px-1 text-left cursor-pointer hover:bg-bg transition-colors"
    :class="{ 'opacity-50': !props.item.time_start }"
    :data-item-id="props.item.id"
    @click="emit('select', props.item)"
  >
    <span class="w-16 flex-shrink-0 text-sm text-ink-dim tabular-nums">
      {{ props.item.time_start ?? '—' }}
    </span>

    <span
      class="w-3 h-3 rounded-full flex-shrink-0"
      :class="{ 'bg-ink-dim': !dotColor(props.item.type) }"
      :style="
        dotColor(props.item.type)
          ? { backgroundColor: dotColor(props.item.type)! }
          : undefined
      "
    />

    <span class="block flex-1 min-w-0">
      <span
        class="text-sm text-ink"
        :class="{ 'line-through': props.item.skipped === true }"
        >{{ props.item.name }}</span
      >
      <span
        v-if="props.item.skipped === true"
        class="ml-2 inline-block rounded-full bg-bg px-2 py-0.5 text-xs font-medium text-ink"
      >
        Skipped
      </span>
      <span
        v-if="props.item.duration"
        class="ml-2 inline-block rounded-full bg-bg px-2 py-0.5 text-xs text-ink-dim"
      >
        {{ formatDuration(props.item.duration) }}
      </span>
      <span
        v-if="linkedBookingCount > 0"
        class="ml-2 inline-block rounded-full bg-bg px-2 py-0.5 text-xs font-medium text-ink"
      >
        {{ linkedBookingCount }} booking{{
          linkedBookingCount === 1 ? '' : 's'
        }}
      </span>
    </span>
  </button>
</template>

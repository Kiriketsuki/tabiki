<script setup lang="ts">
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { ItemType } from '@/lib/trkip-format/types/day'

defineProps<{
  item: PersistedItem
}>()

const emit = defineEmits<{
  select: [item: PersistedItem]
}>()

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
    :class="{ 'opacity-50': !item.time_start }"
    :data-item-id="item.id"
    @click="emit('select', item)"
  >
    <span class="w-16 flex-shrink-0 text-sm text-gray-500 tabular-nums">
      {{ item.time_start ?? '—' }}
    </span>

    <span
      class="w-3 h-3 rounded-full flex-shrink-0"
      :class="{ 'bg-gray-400': !dotColor(item.type) }"
      :style="
        dotColor(item.type)
          ? { backgroundColor: dotColor(item.type)! }
          : undefined
      "
    />

    <div class="flex-1 min-w-0">
      <span class="text-sm text-gray-900">{{ item.name }}</span>
      <span
        v-if="item.duration"
        class="ml-2 inline-block rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500"
      >
        {{ formatDuration(item.duration) }}
      </span>
    </div>
  </div>
</template>

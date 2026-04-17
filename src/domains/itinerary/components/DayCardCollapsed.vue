<script setup lang="ts">
import { computed } from 'vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const props = defineProps<{
  day: PersistedDay
  items: readonly PersistedItem[]
}>()

const emit = defineEmits<{
  toggle: []
}>()

const weekday = computed(() =>
  new Date(props.day.date + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'long',
  }),
)

const formattedDate = computed(() =>
  new Date(props.day.date + 'T00:00:00').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  }),
)

const COLOR_MAP: Record<string, string> = {
  transport: '#7c6af7',
  activity: '#7c6af7',
  stay: '#52c4a0',
  meal: '#e86d6d',
  shopping: '#9ca3af',
  rest: '#9ca3af',
}

function parseTime(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

interface TimelineSegment {
  marginLeft: number
  width: number
  color: string
}

const timelineSegments = computed<readonly TimelineSegment[]>(() => {
  const timed = props.items
    .filter(
      (item): item is PersistedItem & { time_start: string } =>
        !!item.time_start,
    )
    .map((item) => {
      const start = parseTime(item.time_start)
      let end: number
      if (item.time_end) {
        end = parseTime(item.time_end)
      } else if (item.duration) {
        end = start + item.duration
      } else {
        end = start + 60
      }
      return { start, end, type: item.type, sortOrder: item.sort_order }
    })
    .sort((a, b) => a.start - b.start)

  if (timed.length === 0) return []

  const windowStart = Math.min(...timed.map((s) => s.start))
  const windowEnd = Math.max(...timed.map((s) => s.end))
  const span = windowEnd - windowStart

  if (span <= 0) return []

  const positioned = timed.map((s) => ({
    left: ((s.start - windowStart) / span) * 100,
    width: ((s.end - s.start) / span) * 100,
    color: COLOR_MAP[s.type] ?? '#9ca3af',
  }))

  return positioned.map((seg, i) => ({
    marginLeft:
      i === 0
        ? seg.left
        : Math.max(
            0,
            seg.left - (positioned[i - 1].left + positioned[i - 1].width),
          ),
    width: seg.width,
    color: seg.color,
  }))
})
</script>

<template>
  <div
    class="cursor-pointer rounded-card border border-border bg-card p-4 shadow-sm transition-shadow hover:border-accent-primary hover:shadow-md"
    :data-day-id="day.id"
    role="button"
    tabindex="0"
    @click="emit('toggle')"
    @keydown.enter="emit('toggle')"
    @keydown.space.prevent="emit('toggle')"
  >
    <!-- Top row: Day N + weekday -->
    <div class="flex items-baseline gap-2">
      <span class="text-2xl font-bold text-ink"
        >Day {{ day.day_number }}</span
      >
      <span class="text-sm text-pencil">{{ weekday }}</span>
    </div>

    <!-- Second row: title + date + item count -->
    <div class="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-pencil">
      <span v-if="day.title" class="font-medium text-pencil">{{
        day.title
      }}</span>
      <span v-if="day.title" class="text-ink-dim">&middot;</span>
      <span>{{ formattedDate }}</span>
      <span class="text-ink-dim">&middot;</span>
      <span
        >{{ items.length }} {{ items.length === 1 ? 'item' : 'items' }}</span
      >
    </div>

    <!-- Mini timeline bar -->
    <div class="mt-3 flex h-2 w-full overflow-hidden rounded-full bg-surface">
      <template v-if="timelineSegments.length > 0">
        <div
          v-for="(seg, i) in timelineSegments"
          :key="i"
          :style="{
            marginLeft: `${seg.marginLeft}%`,
            width: `${seg.width}%`,
            backgroundColor: seg.color,
          }"
          class="h-full min-w-[2px]"
        />
      </template>
      <div v-else class="h-full w-full rounded-full bg-border" />
    </div>
  </div>
</template>

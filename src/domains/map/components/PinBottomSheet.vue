<script setup lang="ts">
import { computed } from 'vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PinView } from '@/domains/map/stores/use-pin-store'

const props = withDefaults(
  defineProps<{
    readonly visible: boolean
    readonly item: PersistedItem | null
    readonly day: PersistedDay | null
    readonly pinView?: PinView | null
    readonly days?: readonly PersistedDay[]
    readonly activeDayId?: string | null
    readonly isOnline?: boolean
    readonly promoting?: boolean
  }>(),
  {
    pinView: null,
    days: () => [],
    activeDayId: null,
    isOnline: true,
    promoting: false,
  },
)

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'add-to-day', dayId: string): void
}>()

const dayLabel = computed(() => {
  if (!props.day) return 'Unassigned'
  return props.day.title
    ? `Day ${props.day.day_number} · ${props.day.title}`
    : `Day ${props.day.day_number}`
})

const isPoi = computed(() => props.pinView?.pin.source === 'poi')

const promotionDays = computed(() => {
  const preferred = props.activeDayId
  const ordered = [...props.days].sort(
    (left, right) => left.day_number - right.day_number,
  )

  if (!preferred) return ordered

  return ordered.sort((left, right) => {
    if (left.id === preferred) return -1
    if (right.id === preferred) return 1
    return left.day_number - right.day_number
  })
})

const sheetTitle = computed(() => {
  if (props.item) return props.item.name
  return (
    props.pinView?.enrichment?.name ??
    props.pinView?.pin.location.name ??
    props.pinView?.pin.location.address ??
    'Discovery pin'
  )
})

const sheetEyebrow = computed(() =>
  isPoi.value ? 'POI Details' : 'Pin Details',
)

const typeLine = computed(() => {
  if (props.item) {
    return props.item.category
      ? `${props.item.type} · ${props.item.category}`
      : props.item.type
  }

  const enrichment = props.pinView?.enrichment
  if (!enrichment) return 'POI'

  const category = enrichment.categories[0]?.name
  return category ? `POI · ${category}` : 'POI'
})

const locationLines = computed(() => {
  const location = props.item?.location ?? props.pinView?.pin.location
  if (!location) return []

  const lines = [location.name]
  if (location.address) {
    lines.push(location.address)
  }
  if (location.place_id) {
    lines.push(`Place ID: ${location.place_id}`)
  }
  return lines.filter((line): line is string => Boolean(line))
})

const reviewTips = computed(() => {
  if (!props.isOnline) return []
  return props.pinView?.tips.slice(0, 3) ?? []
})

const showPromotionActions = computed(
  () => isPoi.value && promotionDays.value.length > 0,
)

function dayActionLabel(day: PersistedDay): string {
  return day.title
    ? `Add to Day ${day.day_number} · ${day.title}`
    : `Add to Day ${day.day_number}`
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-200 ease-out"
    enter-from-class="translate-y-4 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-150 ease-in"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-4 opacity-0"
  >
    <section
      v-if="visible && (item || pinView)"
      class="pointer-events-auto rounded-[1.6rem] border border-white/10 bg-slate-950/94 p-4 text-white shadow-2xl backdrop-blur"
      data-testid="pin-bottom-sheet"
      aria-label="Selected pin details"
    >
      <div class="flex items-start justify-between gap-4">
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.26em] text-sky-200/75"
          >
            {{ sheetEyebrow }}
          </p>
          <h3 class="mt-2 text-xl font-semibold text-white">
            {{ sheetTitle }}
          </h3>
          <p class="mt-1 text-sm text-slate-300">
            {{ isPoi ? 'Discovery result' : dayLabel }}
          </p>
        </div>

        <button
          type="button"
          class="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-200 transition-colors hover:bg-white/10"
          aria-label="Close pin details"
          @click="emit('close')"
        >
          Close
        </button>
      </div>

      <div
        v-if="pinView?.enrichment?.photo_url"
        class="mt-4 overflow-hidden rounded-[1.2rem] border border-white/8 bg-white/4"
      >
        <img
          :src="pinView.enrichment.photo_url"
          :alt="sheetTitle"
          class="h-40 w-full object-cover"
          loading="lazy"
        />
      </div>

      <dl class="mt-4 grid gap-3 text-sm text-slate-200">
        <div class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2">
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Type
          </dt>
          <dd class="mt-1">
            {{ typeLine }}
          </dd>
        </div>

        <div
          v-if="item && (item.time_start || item.time_end)"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Time
          </dt>
          <dd class="mt-1">
            {{ item.time_start ?? 'Open'
            }}<span v-if="item.time_end"> - {{ item.time_end }}</span>
          </dd>
        </div>

        <div
          v-if="pinView?.enrichment?.rating != null"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Rating
          </dt>
          <dd class="mt-1">
            {{ pinView.enrichment.rating.toFixed(1) }}
          </dd>
        </div>

        <div
          v-if="pinView?.enrichment?.hours"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Hours
          </dt>
          <dd class="mt-1">
            {{ pinView.enrichment.hours.display }}
          </dd>
        </div>

        <div
          v-if="locationLines.length > 0"
          class="rounded-2xl border border-white/8 bg-white/4 px-3 py-2"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Location
          </dt>
          <dd class="mt-1 space-y-1">
            <p v-for="line in locationLines" :key="line">
              {{ line }}
            </p>
          </dd>
        </div>

        <div
          v-if="pinView && !isOnline && pinView.enrichment"
          class="rounded-2xl border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-amber-100"
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-amber-200/80"
          >
            Offline Cache
          </dt>
          <dd class="mt-1">
            Showing cached POI details. Reviews are hidden offline.
          </dd>
        </div>
      </dl>

      <div
        v-if="reviewTips.length > 0"
        class="mt-4 rounded-[1.2rem] border border-white/8 bg-white/4 p-3"
      >
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
        >
          Reviews
        </p>
        <ul class="mt-2 space-y-2 text-sm text-slate-200">
          <li
            v-for="tip in reviewTips"
            :key="tip.id"
            class="rounded-2xl border border-white/8 bg-slate-900/60 px-3 py-2"
          >
            {{ tip.text }}
          </li>
        </ul>
      </div>

      <div
        v-if="showPromotionActions"
        class="mt-4 rounded-[1.2rem] border border-white/8 bg-white/4 p-3"
      >
        <div class="flex items-center justify-between gap-3">
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400"
          >
            Add To Day
          </p>
          <p v-if="promoting" class="text-xs text-slate-400">
            Adding…
          </p>
        </div>

        <div class="mt-3 flex flex-wrap gap-2">
          <button
            v-for="promotionDay in promotionDays"
            :key="promotionDay.id"
            type="button"
            :disabled="promoting"
            class="rounded-full border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :class="
              activeDayId === promotionDay.id
                ? 'border-sky-200/60 bg-sky-400 text-slate-950'
                : 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
            "
            :aria-label="dayActionLabel(promotionDay)"
            @click="emit('add-to-day', promotionDay.id)"
          >
            Day {{ promotionDay.day_number }}
          </button>
        </div>
      </div>
    </section>
  </Transition>
</template>

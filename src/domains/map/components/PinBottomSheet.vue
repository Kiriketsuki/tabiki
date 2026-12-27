<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, nextTick, onScopeDispose, ref, useId, watch } from 'vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import { useDismissibleOverlay } from '@/domains/map/composables/use-dismissible-overlay'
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

const readOnly = useTripReadOnly()
const titleId = useId()
const sheetRef = ref<HTMLElement | null>(null)
const previouslyFocused = ref<HTMLElement | null>(null)

useDismissibleOverlay({
  isOpen: computed(() => props.visible),
  onClose: () => emit('close'),
  rootRef: sheetRef,
  dismissOn: ['esc'],
})

watch(
  () => props.visible,
  async (isVisible) => {
    if (typeof document === 'undefined') return
    if (isVisible) {
      previouslyFocused.value =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      await nextTick()
      sheetRef.value?.focus()
    } else {
      previouslyFocused.value?.focus?.()
      previouslyFocused.value = null
    }
  },
)

onScopeDispose(() => {
  const target = previouslyFocused.value
  if (target && target.isConnected) {
    target.focus()
  }
  previouslyFocused.value = null
})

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
  () => !readOnly.value && isPoi.value && promotionDays.value.length > 0,
)

function dayActionLabel(day: PersistedDay): string {
  return day.title
    ? `Add to Day ${day.day_number} · ${day.title}`
    : `Add to Day ${day.day_number}`
}
</script>

<template>
  <Transition
    enter-active-class="transition duration-(--motion-panel) ease-(--ease-enter)"
    enter-from-class="translate-y-4 opacity-0"
    enter-to-class="translate-y-0 opacity-100"
    leave-active-class="transition duration-(--motion-feedback) ease-(--ease-exit)"
    leave-from-class="translate-y-0 opacity-100"
    leave-to-class="translate-y-4 opacity-0"
  >
    <section
      v-if="visible && (item || pinView)"
      ref="sheetRef"
      data-map-card="place"
      class="pointer-events-auto border p-4 shadow-[var(--shadow-lg)] focus:outline-none"
      style="
        border-radius: var(--radius-modal);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
      data-testid="pin-bottom-sheet"
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
    >
      <div class="flex items-start justify-between gap-4">
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.26em]"
            style="color: var(--color-accent-primary)"
          >
            {{ sheetEyebrow }}
          </p>
          <h3
            :id="titleId"
            class="mt-2 text-xl font-semibold"
            style="font-family: var(--font-display); color: var(--color-ink)"
          >
            {{ sheetTitle }}
          </h3>
          <p class="mt-1 text-sm" style="color: var(--color-ink-dim)">
            {{ isPoi ? 'Discovery result' : dayLabel }}
          </p>
        </div>

        <button
          type="button"
          class="border px-3 py-1.5 text-sm transition-colors hover:bg-[color:var(--color-bg)]"
          style="
            border-radius: var(--radius-stamp);
            border-color: var(--color-border);
            background-color: var(--color-surface);
            color: var(--color-ink);
          "
          aria-label="Close pin details"
          @click="emit('close')"
        >
          <FieldIcon name="close" /> Close
        </button>
      </div>

      <div
        v-if="pinView?.enrichment?.photo_url"
        class="mt-4 overflow-hidden border"
        style="
          border-radius: var(--radius-card);
          border-color: var(--color-border);
          background-color: var(--color-bg);
        "
      >
        <img
          :src="pinView.enrichment.photo_url"
          :alt="sheetTitle"
          class="h-40 w-full object-cover"
          loading="lazy"
        />
      </div>

      <dl class="mt-4 grid gap-3 text-sm" style="color: var(--color-ink)">
        <div
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Type
          </dt>
          <dd class="mt-1">
            {{ typeLine }}
          </dd>
        </div>

        <div
          v-if="item && (item.time_start || item.time_end)"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Time
          </dt>
          <dd
            class="mt-1"
            style="font-family: var(--font-mono); color: var(--color-pencil)"
          >
            {{ item.time_start ?? 'Open'
            }}<span v-if="item.time_end"> - {{ item.time_end }}</span>
          </dd>
        </div>

        <div
          v-if="pinView?.enrichment?.rating != null"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Rating
          </dt>
          <dd class="mt-1" style="font-family: var(--font-mono)">
            {{ pinView.enrichment.rating.toFixed(1) }}
          </dd>
        </div>

        <div
          v-if="pinView?.enrichment?.hours"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            Hours
          </dt>
          <dd class="mt-1">
            {{ pinView.enrichment.hours.display }}
          </dd>
        </div>

        <div
          v-if="locationLines.length > 0"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-border);
            background-color: var(--color-bg);
          "
        >
          <dt
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            <FieldIcon name="location" /> Location
          </dt>
          <dd class="mt-1 space-y-1">
            <p v-for="line in locationLines" :key="line">
              {{ line }}
            </p>
          </dd>
        </div>

        <div
          v-if="pinView && !isOnline && pinView.enrichment"
          class="border px-3 py-2"
          style="
            border-radius: var(--radius-card);
            border-color: var(--color-accent-danger);
            background-color: var(--color-surface);
            color: var(--color-accent-danger);
          "
        >
          <dt class="text-[11px] font-semibold uppercase tracking-[0.22em]">
            Offline Cache
          </dt>
          <dd class="mt-1">
            Showing cached POI details. Reviews are hidden offline.
          </dd>
        </div>
      </dl>

      <div
        v-if="reviewTips.length > 0"
        class="mt-4 border p-3"
        style="
          border-radius: var(--radius-card);
          border-color: var(--color-border);
          background-color: var(--color-bg);
        "
      >
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.22em]"
          style="color: var(--color-ink-dim)"
        >
          Reviews
        </p>
        <ul class="mt-2 space-y-2 text-sm" style="color: var(--color-ink)">
          <li
            v-for="tip in reviewTips"
            :key="tip.id"
            class="border px-3 py-2"
            style="
              border-radius: var(--radius-paper);
              border-color: var(--color-border);
              background-color: var(--color-surface);
            "
          >
            {{ tip.text }}
          </li>
        </ul>
      </div>

      <div
        v-if="showPromotionActions"
        class="mt-4 border p-3"
        style="
          border-radius: var(--radius-card);
          border-color: var(--color-border);
          background-color: var(--color-bg);
        "
      >
        <div class="flex items-center justify-between gap-3">
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.22em]"
            style="color: var(--color-ink-dim)"
          >
            <FieldIcon name="add" /> Add To Day
          </p>
          <p
            v-if="promoting"
            class="text-xs"
            style="color: var(--color-ink-dim)"
          >
            Adding…
          </p>
        </div>

        <div class="mt-3 flex flex-wrap gap-2">
          <button
            v-for="promotionDay in promotionDays"
            :key="promotionDay.id"
            type="button"
            :disabled="promoting"
            class="border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            style="border-radius: var(--radius-pill)"
            :class="
              activeDayId === promotionDay.id
                ? 'border-[color:var(--color-accent-primary)] bg-[color:var(--color-accent-primary)] text-[color:var(--color-surface)]'
                : 'border-[color:var(--color-border)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:bg-[color:var(--color-bg)]'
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

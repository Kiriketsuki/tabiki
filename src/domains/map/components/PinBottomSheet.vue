<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import './map-tools.css'
import { dayWords } from '@/shared/date-words'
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
    /** Says that the place is not in the plan. */
    readonly problem?: string
  }>(),
  {
    pinView: null,
    days: () => [],
    activeDayId: null,
    isOnline: true,
    promoting: false,
    problem: '',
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
  if (!props.day) return 'Without a day'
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
    'Place'
  )
})

const sheetEyebrow = computed(() => (isPoi.value ? 'Place' : 'Stop'))

const typeLine = computed(() => {
  if (props.item) {
    return props.item.category
      ? `${props.item.type} · ${props.item.category}`
      : props.item.type
  }

  const enrichment = props.pinView?.enrichment
  return enrichment?.categories[0]?.name ?? ''
})

const locationLines = computed(() => {
  const location = props.item?.location ?? props.pinView?.pin.location
  if (!location) return []

  const lines = [location.name]
  if (location.address) {
    lines.push(location.address)
  }
  return lines.filter(
    (line): line is string => Boolean(line) && line !== sheetTitle.value,
  )
})

const reviewTips = computed(() => {
  if (!props.isOnline) return []
  return props.pinView?.tips.slice(0, 3) ?? []
})

const showPromotionActions = computed(
  () => !readOnly.value && isPoi.value && promotionDays.value.length > 0,
)

function dayActionLabel(day: PersistedDay): string {
  const name = [`Add to day ${day.day_number}`, day.title]
  return [name.filter(Boolean).join(' · '), dayWords(day.date)]
    .filter(Boolean)
    .join(', ')
}
</script>

<template>
  <Transition name="map-leaf">
    <section
      v-if="visible && (item || pinView)"
      ref="sheetRef"
      data-map-card="place"
      class="map-leaf"
      data-testid="pin-bottom-sheet"
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
    >
      <header>
        <div>
          <small>{{ sheetEyebrow }}</small>
          <h3 :id="titleId">{{ sheetTitle }}</h3>
          <small>{{ isPoi ? 'Result of your search' : dayLabel }}</small>
        </div>
        <PaperButton
          kind="quiet"
          class="paper-edge"
          aria-label="Close"
          @click="emit('close')"
        >
          <FieldIcon name="close" />
        </PaperButton>
      </header>

      <div v-if="showPromotionActions" class="map-part">
        <strong>Add to a day</strong>
        <p v-if="problem" role="alert">{{ problem }}</p>
        <small v-if="promoting">Adding…</small>
        <div class="map-days">
          <PaperButton
            v-for="promotionDay in promotionDays"
            :key="promotionDay.id"
            :kind="activeDayId === promotionDay.id ? 'primary' : undefined"
            :disabled="promoting"
            :aria-label="dayActionLabel(promotionDay)"
            @click="emit('add-to-day', promotionDay.id)"
          >
            <span>
              Day {{ promotionDay.day_number }}
              <small v-if="promotionDay.date">
                {{ dayWords(promotionDay.date) }}
              </small>
            </span>
          </PaperButton>
        </div>
      </div>

      <img
        v-if="pinView?.enrichment?.photo_url"
        :src="pinView.enrichment.photo_url"
        :alt="sheetTitle"
        loading="lazy"
      />

      <dl class="map-facts">
        <div v-if="typeLine">
          <dt>Kind</dt>
          <dd>{{ typeLine }}</dd>
        </div>
        <div v-if="item && (item.time_start || item.time_end)">
          <dt>Time</dt>
          <dd>
            {{ item.time_start ?? 'Until'
            }}<span v-if="item.time_end"
              >{{ item.time_start ? ' - ' : ' ' }}{{ item.time_end }}</span
            >
          </dd>
        </div>
        <div v-if="pinView?.enrichment?.rating != null">
          <dt>Rating</dt>
          <dd>{{ pinView.enrichment.rating.toFixed(1) }}</dd>
        </div>
        <div v-if="pinView?.enrichment?.hours">
          <dt>Opening hours</dt>
          <dd>{{ pinView.enrichment.hours.display }}</dd>
        </div>
        <div v-if="locationLines.length > 0">
          <dt>Place</dt>
          <dd>
            <p v-for="line in locationLines" :key="line">{{ line }}</p>
          </dd>
        </div>
        <div v-if="pinView && !isOnline && pinView.enrichment">
          <dt>No signal</dt>
          <dd>You see saved details. Reviews need a signal.</dd>
        </div>
      </dl>

      <div v-if="reviewTips.length > 0" class="map-part">
        <strong>Reviews</strong>
        <ul class="map-part">
          <li v-for="tip in reviewTips" :key="tip.id">{{ tip.text }}</li>
        </ul>
      </div>
    </section>
  </Transition>
</template>

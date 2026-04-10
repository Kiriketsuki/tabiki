<script setup lang="ts">
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from 'vue'
import { useRoute } from 'vue-router'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import { useTripViewportStore } from '@/domains/itinerary/stores/trip-viewport-store'
import { useRouteLayerStore } from '@/domains/route/stores/route-layer-store'
import TripMapSurface from '@/domains/map/components/TripMapSurface.vue'
import DayList from '../components/DayList.vue'
import ItemListFallbackView from '../components/ItemListFallbackView.vue'
import MapResizablePanel from '../components/MapResizablePanel.vue'
import ItemModal from '../components/ItemModal.vue'
import TimelineStrip from '../components/TimelineStrip.vue'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'

const route = useRoute()
const context = useTripContextStore()
const preferences = usePreferencesStore()
const viewport = useTripViewportStore()
const routeLayer = useRouteLayerStore()

const slug = Array.isArray(route.params.slug)
  ? route.params.slug[0]
  : route.params.slug

const db = inject(DB_KEY)

onMounted(async () => {
  if (!db) {
    await context.loadTrip(slug, () =>
      Promise.reject(new Error('Database not available')),
    )
    return
  }
  const repo = new TripRepository(db)
  routeLayer.start({
    db,
    findTrip: (s) => repo.findWithEverything(s),
  })
  await context.loadTrip(slug, (s) => repo.findWithEverything(s))
})

onUnmounted(() => {
  routeLayer.stop()
  viewport.reset()
  context.clear()
})

const selectedItem = ref<PersistedItem | null>(null)
const modalMode = ref<'view' | 'create'>('view')
const modalDayId = ref<string | null>(null)
const showModal = ref(false)
const contentScrollEl = ref<HTMLElement | null>(null)

function handleSelectItem(item: PersistedItem) {
  selectedItem.value = item
  modalMode.value = 'view'
  modalDayId.value = null
  showModal.value = true
}

function handleCreateItem(dayId: string) {
  selectedItem.value = null
  modalMode.value = 'create'
  modalDayId.value = dayId
  showModal.value = true
}

function handleCreateItemFab() {
  selectedItem.value = null
  modalMode.value = 'create'
  modalDayId.value = null
  showModal.value = true
}

function handleModalClose() {
  showModal.value = false
  selectedItem.value = null
  modalDayId.value = null
}

const viewMode = computed(() => preferences.tripViewMode)
const tripTitle = computed(() => context.trip?.name ?? slug)
const hasTimelineStrip = computed(() =>
  context.items.some((item) => !!item.time_start),
)
const contentPaddingBottom = computed(() =>
  hasTimelineStrip.value ? '19rem' : '6rem',
)
const fabBottom = computed(() =>
  hasTimelineStrip.value ? '16.5rem' : '1.5rem',
)
const tripSummary = computed(() => {
  const dayCount = context.days.length
  const itemCount = context.items.length
  if (dayCount === 0) return 'Loading itinerary'
  return `${dayCount} ${dayCount === 1 ? 'day' : 'days'} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`
})

function setViewMode(mode: 'cards' | 'list'): void {
  preferences.setTripViewMode(mode)
}

watch(
  () => context.days.length,
  (dayCount) => {
    if (
      dayCount > 0 &&
      viewport.windowStart === 0 &&
      viewport.windowEnd === 0
    ) {
      viewport.initializeToFullTrip()
    }
  },
  { immediate: true },
)

function scrollItemIntoView(item: PersistedItem | null): void {
  const container = contentScrollEl.value
  if (!container || !item) return

  const target = container.querySelector<HTMLElement>(
    `[data-item-id="${item.id}"]`,
  )
  const fallback = container.querySelector<HTMLElement>(
    `[data-day-id="${item.day_id}"]`,
  )

  ;(target ?? fallback)?.scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  })
}

watch(
  () => (viewport.isPlaying ? (viewport.activeItem?.id ?? null) : null),
  async (itemId, previousItemId) => {
    if (!itemId || itemId === previousItemId) return

    const item =
      context.items.find((candidate) => candidate.id === itemId) ?? null
    await nextTick()
    scrollItemIntoView(item)
  },
)
</script>

<template>
  <div class="relative flex h-full flex-col">
    <!-- Loading state -->
    <div v-if="context.loading" class="flex flex-1 items-center justify-center">
      <div class="w-full max-w-md space-y-4 px-4">
        <div class="h-6 w-2/3 animate-pulse rounded bg-gray-200" />
        <div class="h-4 w-full animate-pulse rounded bg-gray-200" />
        <div class="h-4 w-5/6 animate-pulse rounded bg-gray-200" />
        <div class="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
      </div>
    </div>

    <!-- Error state -->
    <div
      v-else-if="context.error"
      class="flex flex-1 items-center justify-center px-4"
    >
      <div
        class="w-full max-w-md rounded-lg border border-red-300 bg-red-50 p-6"
      >
        <div class="flex items-start gap-3">
          <svg
            class="mt-0.5 h-5 w-5 shrink-0 text-red-500"
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fill-rule="evenodd"
              d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.28 7.22a.75.75 0 00-1.06 1.06L8.94 10l-1.72 1.72a.75.75 0 101.06 1.06L10 11.06l1.72 1.72a.75.75 0 101.06-1.06L11.06 10l1.72-1.72a.75.75 0 00-1.06-1.06L10 8.94 8.28 7.22z"
              clip-rule="evenodd"
            />
          </svg>
          <div>
            <h3 class="text-sm font-medium text-red-800">
              Failed to load trip
            </h3>
            <p class="mt-1 text-sm text-red-700">{{ context.error }}</p>
          </div>
        </div>
      </div>
    </div>

    <!-- Loaded state -->
    <div v-else-if="context.isLoaded" class="flex min-h-0 flex-1 flex-col">
      <div
        ref="contentScrollEl"
        class="min-h-0 flex-1 overflow-y-auto"
        :style="{ paddingBottom: contentPaddingBottom }"
      >
        <header
          class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 bg-white/90 px-4 py-4"
        >
          <div>
            <p
              class="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500"
            >
              Trip Detail
            </p>
            <h1 class="text-2xl font-semibold text-slate-900">
              {{ tripTitle }}
            </h1>
            <p class="mt-1 text-sm text-slate-600">{{ tripSummary }}</p>
          </div>

          <div
            class="flex items-center gap-2"
          >
            <router-link
              class="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:border-slate-300 hover:text-slate-900"
              :to="{ name: 'bookings', params: { slug } }"
            >
              Bookings
            </router-link>
            <div class="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                class="rounded-full px-4 py-2 text-sm font-medium transition-colors"
                data-view-mode="cards"
                :aria-pressed="viewMode === 'cards'"
                :class="
                  viewMode === 'cards'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                "
                @click="setViewMode('cards')"
              >
                Cards
              </button>
              <button
                type="button"
                class="rounded-full px-4 py-2 text-sm font-medium transition-colors"
                data-view-mode="list"
                :aria-pressed="viewMode === 'list'"
                :class="
                  viewMode === 'list'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                "
                @click="setViewMode('list')"
              >
                List
              </button>
            </div>
          </div>
        </header>

        <div class="min-h-0 flex-1 px-4 py-4">
          <DayList
            v-if="viewMode === 'cards'"
            :days="context.days"
            :items-by-day-id="context.itemsByDayId"
            @select-item="handleSelectItem"
            @create-item="handleCreateItem"
          />

          <div v-else class="flex h-full min-h-0 flex-col gap-4">
            <ItemListFallbackView
              :days="context.days"
              :items-by-day-id="context.itemsByDayId"
              @select-item="handleSelectItem"
            />
            <MapResizablePanel>
              <TripMapSurface
                v-if="context.trip"
                :trip-id="context.trip.id"
                :trip-name="context.trip.name"
                :destinations="context.destinations"
                :trip-end-date="context.trip.end_date"
              />
            </MapResizablePanel>
          </div>
        </div>
      </div>

      <TimelineStrip
        v-if="hasTimelineStrip"
        :days="context.days"
        :items-by-day-id="context.itemsByDayId"
        :scroll-target="contentScrollEl"
        @select-item="handleSelectItem"
      />
    </div>

    <!-- Item modal -->
    <ItemModal
      v-if="showModal"
      :item="selectedItem"
      :mode="modalMode"
      :day-id="modalDayId"
      :days="context.days"
      @close="handleModalClose"
    />

    <!-- FAB: create item without pre-filled day -->
    <button
      v-if="context.isLoaded"
      class="absolute right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg transition-colors hover:bg-indigo-700"
      aria-label="Add item"
      :style="{ bottom: fabBottom }"
      @click="handleCreateItemFab"
    >
      <span class="text-2xl leading-none">+</span>
    </button>
  </div>
</template>

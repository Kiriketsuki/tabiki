<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, onMounted, ref } from 'vue'
import { VueDraggable, type DraggableEvent } from 'vue-draggable-plus'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '@/domains/itinerary/models/persisted'
import { useItemDrag } from '@/domains/itinerary/composables/use-item-drag'
import {
  type ViewportDayState,
  useViewportHighlight,
} from '@/domains/itinerary/composables/use-viewport-highlight'

const props = defineProps<{
  days: readonly PersistedDay[]
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
}>()

const emit = defineEmits<{
  'select-item': [item: PersistedItem]
}>()

interface DaySection {
  readonly day: PersistedDay
  readonly weekday: string
  readonly formattedDate: string
  readonly cityName: string | null
  readonly items: PersistedItem[]
  readonly state: ViewportDayState
}

const viewportHighlight = useViewportHighlight()
const itemDrag = useItemDrag({
  days: computed(() => props.days),
  itemsByDayId: computed(() => props.itemsByDayId),
})
const dragItemsByDay = itemDrag.itemsByDay
const dragIsSaving = itemDrag.isSaving
const dragError = itemDrag.error
const usesTouchLongPress = ref(false)

const DAY_ACCENTS = ['#7c6af7', '#4f8df6', '#52c4a0', '#e86d6d', '#f0b45a']
const ITEM_DOT_COLORS: Record<PersistedItem['type'], string> = {
  activity: '#7c6af7',
  meal: '#e86d6d',
  transport: '#4f8df6',
  stay: '#52c4a0',
  shopping: '#f0b45a',
  rest: '#94a3b8',
}

function accentForDay(dayNumber: number): string {
  return DAY_ACCENTS[(dayNumber - 1) % DAY_ACCENTS.length]
}

function formatWeekday(day: PersistedDay): string {
  return new Date(`${day.date}T00:00:00`).toLocaleDateString('en-US', {
    weekday: 'long',
  })
}

function formatDate(day: PersistedDay): string {
  return new Date(`${day.date}T00:00:00`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

function cityNameForDay(day: PersistedDay): string | null {
  return day.cities?.[0] ?? null
}

function handleSelectItem(item: PersistedItem): void {
  emit('select-item', item)
}

const sortedDays = computed(() =>
  viewportHighlight.getRenderedDays(
    props.days.slice().sort((a, b) => a.day_number - b.day_number),
  ),
)

const sections = computed<DaySection[]>(() =>
  sortedDays.value.map((day) => ({
    day,
    weekday: formatWeekday(day),
    formattedDate: formatDate(day),
    cityName: cityNameForDay(day),
    items: dragItemsByDay[day.id] ?? [],
    state: viewportHighlight.classifyDay(day),
  })),
)

const showFilteredEmptyState = computed(
  () =>
    viewportHighlight.mode.value === 'filter' &&
    sections.value.every((section) => section.items.length === 0),
)

const dragHandleSelector = computed(() =>
  usesTouchLongPress.value ? undefined : '.drag-handle',
)

function handleDayAdd(
  dayId: string,
  event: DraggableEvent<PersistedItem>,
): Promise<void> {
  return itemDrag.handleDayAdd(dayId, event)
}

function handleDayReorder(dayId: string): Promise<void> {
  return itemDrag.handleDayReorder(dayId)
}

onMounted(() => {
  usesTouchLongPress.value =
    window.matchMedia?.('(pointer: coarse)').matches ?? false
})
</script>

<template>
  <section
    class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[1.75rem] border border-slate-200/70 bg-white/90 shadow-[0_20px_60px_rgba(15,23,42,0.08)]"
  >
    <header
      class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/90 px-4 py-4"
    >
      <div>
        <p
          class="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500"
        >
          List Editor
        </p>
        <h2 class="text-lg font-semibold text-slate-900">
          Day-grouped itinerary cards
        </h2>
      </div>

      <div class="flex items-center gap-2">
        <button
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
          :class="
            viewportHighlight.mode.value === 'highlight'
              ? 'border-sky-300 bg-sky-100 text-sky-900'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
          "
          @click="viewportHighlight.setMode('highlight')"
        >
          Highlight Window
        </button>
        <button
          type="button"
          class="rounded-full border px-3 py-1.5 text-sm font-medium transition-colors"
          :class="
            viewportHighlight.mode.value === 'filter'
              ? 'border-sky-300 bg-sky-100 text-sky-900'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
          "
          @click="viewportHighlight.setMode('filter')"
        >
          <FieldIcon name="search" /> Filter Window
        </button>
      </div>
    </header>

    <div
      class="min-h-0 flex-1 overflow-y-auto px-4 py-4 transition-opacity"
      :class="dragIsSaving ? 'pointer-events-none opacity-60' : ''"
    >
      <div
        v-if="dragError"
        class="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"
      >
        {{ dragError }}
      </div>

      <div
        v-if="showFilteredEmptyState"
        data-list-empty-state="true"
        class="flex h-full min-h-56 items-center justify-center rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50/70 px-6 text-center"
      >
        <div class="max-w-sm space-y-2">
          <p
            class="text-sm font-semibold uppercase tracking-[0.22em] text-slate-500"
          >
            Empty Window
          </p>
          <h3 class="text-xl font-semibold text-slate-900">
            <FieldIcon name="empty" /> No items in this window
          </h3>
          <p class="text-sm text-slate-600">
            Slide the viewport or switch back to highlight mode to edit days
            outside the current window.
          </p>
        </div>
      </div>

      <div v-else class="space-y-5">
        <section
          v-for="section in sections"
          :key="section.day.id"
          class="space-y-3 transition-opacity"
          :class="section.state.dimmed ? 'opacity-45' : 'opacity-100'"
          :data-day-id="section.day.id"
        >
          <div
            class="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-[0_12px_30px_rgba(15,23,42,0.06)]"
          >
            <header
              class="border-b px-4 py-4"
              :class="
                section.state.highlighted
                  ? 'border-transparent bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-900'
              "
              :style="
                section.state.highlighted
                  ? {
                      backgroundImage: `linear-gradient(135deg, ${accentForDay(section.day.day_number)} 0%, #0f172a 68%)`,
                    }
                  : undefined
              "
            >
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xl font-semibold">
                      Day {{ section.day.day_number }}
                    </span>
                    <span
                      class="rounded-full px-2 py-0.5 text-xs font-medium"
                      :class="
                        section.state.highlighted
                          ? 'bg-white/15 text-white'
                          : 'bg-slate-200 text-slate-700'
                      "
                    >
                      {{ section.weekday }}
                    </span>
                  </div>
                  <div
                    class="mt-1 flex flex-wrap items-center gap-2 text-sm"
                    :class="
                      section.state.highlighted
                        ? 'text-white/80'
                        : 'text-slate-600'
                    "
                  >
                    <span>{{ section.formattedDate }}</span>
                    <span v-if="section.cityName">•</span>
                    <span v-if="section.cityName">{{ section.cityName }}</span>
                  </div>
                </div>

                <div
                  class="h-2.5 w-24 overflow-hidden rounded-full"
                  :style="{
                    backgroundColor: `${accentForDay(section.day.day_number)}26`,
                  }"
                >
                  <div
                    class="h-full rounded-full"
                    :style="{
                      width: section.items.length > 0 ? '100%' : '35%',
                      backgroundColor: accentForDay(section.day.day_number),
                    }"
                  />
                </div>
              </div>
            </header>

            <div class="px-3 py-3">
              <template v-if="section.items.length > 0">
                <VueDraggable
                  v-model="dragItemsByDay[section.day.id]"
                  class="space-y-2"
                  :data-day-id="section.day.id"
                  :data-day-list="section.day.id"
                  group="trip-items"
                  :animation="180"
                  :delay="400"
                  delay-on-touch-only
                  force-fallback
                  fallback-on-body
                  :handle="dragHandleSelector"
                  ghost-class="item-list-fallback__ghost"
                  chosen-class="item-list-fallback__chosen"
                  :disabled="dragIsSaving"
                  @start="itemDrag.handleDragStart"
                  @end="itemDrag.handleDragEnd"
                  @update="handleDayReorder(section.day.id)"
                  @add="handleDayAdd(section.day.id, $event)"
                >
                  <div
                    v-for="item in section.items"
                    :key="item.id"
                    class="item-list-fallback__row group flex items-center gap-3 rounded-2xl border border-transparent bg-white px-2 py-2 transition-colors hover:border-slate-200 hover:bg-slate-50"
                    :class="{ 'opacity-60': !item.time_start }"
                    :data-item-id="item.id"
                  >
                    <span
                      class="drag-handle flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      role="img"
                      aria-hidden="true"
                      :data-drag-handle="item.id"
                      @click.stop
                    >
                      ⠿
                    </span>

                    <button
                      type="button"
                      class="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors"
                      :data-item-select="item.id"
                      @click="handleSelectItem(item)"
                    >
                      <span
                        class="w-14 shrink-0 text-sm font-medium tabular-nums text-slate-500"
                      >
                        {{ item.time_start ?? '—' }}
                      </span>

                      <span
                        class="h-2.5 w-2.5 shrink-0 rounded-full"
                        :style="{ backgroundColor: ITEM_DOT_COLORS[item.type] }"
                      />

                      <div class="min-w-0 flex-1">
                        <div
                          class="truncate text-sm font-semibold text-slate-900"
                        >
                          {{ item.name }}
                        </div>
                        <div class="mt-1 text-xs capitalize text-slate-500">
                          <FieldIcon :name="item.type" /> {{ item.type }}
                        </div>
                      </div>
                    </button>
                  </div>
                </VueDraggable>
              </template>

              <p
                v-else
                class="rounded-2xl border border-dashed border-slate-200 bg-slate-50/80 px-4 py-6 text-center text-sm text-slate-500"
              >
                <FieldIcon name="empty" /> No items planned for this day
              </p>
            </div>
          </div>

          <div
            class="h-px w-full bg-gradient-to-r from-transparent via-slate-300 to-transparent"
            :style="{
              backgroundImage: `linear-gradient(90deg, transparent 0%, ${accentForDay(section.day.day_number)}55 50%, transparent 100%)`,
            }"
          />
        </section>
      </div>
    </div>
  </section>
</template>

<style scoped>
.item-list-fallback__ghost {
  opacity: 0.35;
  background: rgb(224 242 254);
  border: 1px dashed rgb(56 189 248);
}

.item-list-fallback__chosen {
  box-shadow: 0 14px 34px rgb(14 165 233 / 0.18);
}
</style>

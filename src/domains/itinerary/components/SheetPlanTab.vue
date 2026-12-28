<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperChoice } from '@/shared/ui/paper'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  useTemplateRef,
  watch,
} from 'vue'
import DayList from './DayList.vue'
import { useTripReadOnly } from '@/domains/trip/composables/use-trip-read-only'
import {
  useDayExpansion,
  type DayExpansion,
} from '../composables/use-day-expansion'
import {
  useReadingPlace,
  type ReadingPlace,
} from '../composables/use-reading-place'
import { useOpenAllDays } from '../composables/use-open-all-days'
import DateRangeWarning from './DateRangeWarning.vue'
import PlanHourColumn from './PlanHourColumn.vue'
import PlanTripOverview from './PlanTripOverview.vue'
import StopsOffMap from './StopsOffMap.vue'
import UnscheduledSwimlane from './UnscheduledSwimlane.vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import type { PersistedItem } from '../models/persisted'
import type { PersistedPin } from '@/domains/map/models/persisted'

interface AdaptedPlanDay {
  id: string
  dateISO: string
  label: string
  items: ReadonlyArray<PersistedItem>
}

interface Props {
  days: ReadonlyArray<PersistedDay>
  itemsByDayId: ReadonlyMap<string, ReadonlyArray<PersistedItem>>
  todayId?: string | null
  /** The day that opens by itself, such as today on a travel day. */
  openDayId?: string | null
  tripTitle?: string
  outOfRangeDayCount?: number
  doubleDates?: ReadonlyArray<string>
  unscheduledPins?: ReadonlyArray<PersistedPin>
  assigningPinId?: string | null
  highlightedDayNumbers?: ReadonlyArray<number>
  /** The next stop of the trip. The map draws a ring around it. */
  nextItemId?: string
  /** The stops that run now. Today calls each of them "Now". */
  nowItemIds?: ReadonlyArray<string>
  /** The open day that has the map beside its list. */
  shownDayId?: string | null
  /** Empty days outside the trip dates or without a date. */
  removableDayCount?: number
  /** The page keeps the open days while a person looks at another tab. */
  expansion?: DayExpansion
}

const props = withDefaults(defineProps<Props>(), {
  todayId: null,
  openDayId: null,
  tripTitle: '',
  outOfRangeDayCount: 0,
  doubleDates: () => [],
  unscheduledPins: () => [],
  assigningPinId: null,
  highlightedDayNumbers: () => [],
  nextItemId: undefined,
  nowItemIds: () => [],
  shownDayId: null,
  removableDayCount: 0,
  expansion: undefined,
})

const readOnly = useTripReadOnly()

const emit = defineEmits<{
  (e: 'createItem', dayId: string): void
  (e: 'selectItem', item: PersistedItem): void
  (e: 'addDay'): void
  (e: 'removeEmptyDays'): void
  /** The day that a person opened last. The map shows its way. */
  (e: 'showDay', dayId: string | null): void
  /** The day and the stops that a person reads in the list. */
  (e: 'read', place: ReadingPlace): void
  /** The next stop needs so many pixels of the page. Zero gives them back. */
  (e: 'needsHeight', px: number): void
  (e: 'assignPin', payload: { pin: PersistedPin; dayId: string }): void
}>()

const expandedItemId = ref<string | null>(null)
const zoom = ref('day')
const VIEWS = [
  { value: 'hour', label: 'By hour' },
  { value: 'day', label: 'By day' },
  { value: 'trip', label: 'Whole trip' },
]
const viewLabel = useId()

const {
  expandedIds,
  isExpanded,
  openedByPlan,
  toggle,
  expand,
  expandAll,
  collapseAll,
} = props.expansion ?? useDayExpansion()

const root = useTemplateRef<HTMLElement>('root')
const choice = useTemplateRef<HTMLElement>('choice')

const allDays = useOpenAllDays(root, { expandedIds, expandAll })
useReadingPlace(
  root,
  () => props.shownDayId,
  isExpanded,
  [() => props.shownDayId, expandedIds, () => props.itemsByDayId, zoom],
  (place) => emit('read', place),
)

const pageOf = (day: HTMLElement) =>
  day.closest<HTMLElement>('[role="tabpanel"]')

const dayElement = (dayId: string) =>
  root.value?.querySelector<HTMLElement>(`[data-day-id="${CSS.escape(dayId)}"]`)

/** The map moves beside the list after the page knows the shown day. */
async function showDay(dayId: string | null): Promise<void> {
  emit('showDay', dayId)
  await nextTick()
  await nextTick()
}

async function toggleDay(dayId: string): Promise<void> {
  allDays.finish()
  toggle(dayId)
  const isOpen = isExpanded(dayId)
  if (!isOpen) emit('needsHeight', 0)
  await showDay(isOpen ? dayId : null)
  const day = dayElement(dayId)
  const page = day && pageOf(day)
  if (!page) return
  const top = day.getBoundingClientRect().top - page.getBoundingClientRect().top
  // The way of the day starts at its heading. A closed day only stays in view.
  if (isOpen || top < 0 || top + day.offsetHeight > page.clientHeight) {
    page.scrollTo({ top: page.scrollTop + top, behavior: 'instant' })
  }
}

function openAllDays(dayIds: string[]): void {
  void allDays.open(dayIds, () => {
    emit('needsHeight', 0)
    return showDay(null)
  })
}

function closeAllDays(): void {
  allDays.cancel()
  collapseAll()
  void showDay(null)
}

/** The heading of the day stays at the top, so the next stop fits below it. */
function showNextStopOf(day: HTMLElement): void {
  const page = pageOf(day)
  const heading = [...day.querySelectorAll<HTMLElement>('[data-day-heading]')]
  const stop = day.querySelector<HTMLElement>('[data-mark="next"]')
  if (!page || !stop) {
    day.scrollIntoView({ block: 'start', behavior: 'instant' })
    return
  }
  const headingPx = heading.reduce((sum, part) => sum + part.offsetHeight, 0)
  const needed = headingPx + stop.offsetHeight
  emit('needsHeight', needed)

  const origin = page.getBoundingClientRect().top - page.scrollTop
  const dayTop = day.getBoundingClientRect().top - origin
  const stopEnd = stop.getBoundingClientRect().bottom - origin
  page.scrollTo({
    top: Math.max(dayTop, stopEnd - Math.max(page.clientHeight, needed)),
    behavior: 'instant',
  })
}

/** The choice lies over a long view, so one complete day must fit above it. */
watch(
  zoom,
  (view) => {
    if (view !== 'trip') return
    const heights = [
      ...(root.value?.querySelectorAll<HTMLElement>('[data-overview-day]') ??
        []),
    ].map((day) => day.offsetHeight)
    const choicePx = choice.value?.offsetHeight ?? 0
    if (heights.length > 0) emit('needsHeight', Math.max(...heights) + choicePx)
  },
  { flush: 'post' },
)

const PERSON_ACTS = ['pointerdown', 'wheel', 'keydown'] as const
let stopFollowing = () => {}
onBeforeUnmount(() => stopFollowing())

/** The title, the save line and the handwriting come later and move the list. */
function keepNextStopInSight(day: HTMLElement): void {
  stopFollowing()
  showNextStopOf(day)
  const page = pageOf(day)
  if (!page || typeof ResizeObserver === 'undefined') return

  const observer = new ResizeObserver(() => showNextStopOf(day))
  observer.observe(page)
  observer.observe(day)
  // From the first act on, the person decides what is in sight.
  stopFollowing = () => {
    observer.disconnect()
    for (const act of PERSON_ACTS)
      window.removeEventListener(act, stopFollowing)
  }
  for (const act of PERSON_ACTS)
    window.addEventListener(act, stopFollowing, { passive: true })
}

watch(
  () => props.openDayId,
  async (dayId) => {
    if (!dayId || openedByPlan.value === dayId) return
    openedByPlan.value = dayId
    expand(dayId)
    await showDay(dayId)
    const day = dayElement(dayId)
    if (day) keepNextStopInSight(day)
  },
  { immediate: true, flush: 'post' },
)

function getDayItems(dayId: string): ReadonlyArray<PersistedItem> {
  return props.itemsByDayId.get(dayId) ?? []
}

const adaptedDays = computed<ReadonlyArray<AdaptedPlanDay>>(() =>
  props.days.map((day) => ({
    id: day.id,
    dateISO: day.date,
    label: day.title ?? `Day ${day.day_number}`,
    items: getDayItems(day.id),
  })),
)

const hasItineraryItems = computed(() =>
  props.days.some((day) => getDayItems(day.id).length > 0),
)

const showInlineEmptyState = computed(
  () => !hasItineraryItems.value && props.unscheduledPins.length === 0,
)

/** The day that a person sees before they choose one. */
const firstDay = computed(
  () =>
    adaptedDays.value.find((day) => day.id === props.todayId) ??
    adaptedDays.value[0],
)

function handleSelect(itemId: string): void {
  expandedItemId.value = expandedItemId.value === itemId ? null : itemId
}

function handleSelectDay(dayId: string): void {
  const day = adaptedDays.value.find((candidate) => candidate.id === dayId)
  expandedItemId.value = day?.items[0]?.id ?? null
  zoom.value = 'day'
}

const focusedDay = computed(() => {
  if (adaptedDays.value.length === 0) return null

  const expanded = adaptedDays.value.find((day) =>
    day.items.some((item) => item.id === expandedItemId.value),
  )

  return expanded ?? firstDay.value ?? null
})
</script>

<template>
  <section ref="root" class="plan-tab" aria-label="Plan">
    <DateRangeWarning
      :out-of-range-day-count="outOfRangeDayCount"
      :double-dates="readOnly ? [] : doubleDates"
      :removable-day-count="readOnly ? 0 : removableDayCount"
      @remove="emit('removeEmptyDays')"
    />

    <UnscheduledSwimlane
      :pins="unscheduledPins"
      :days="days"
      :assigning-pin-id="assigningPinId"
      @assign="emit('assignPin', $event)"
    />

    <StopsOffMap
      v-if="!readOnly"
      :days="days"
      :items-by-day-id="itemsByDayId"
    />

    <p v-if="showInlineEmptyState" class="plan-tab__inline-empty" role="status">
      {{
        readOnly
          ? 'This trip has no stops yet.'
          : 'Tap the map or add a stop to start your plan.'
      }}
    </p>

    <DayList
      v-if="zoom === 'day'"
      :days="days"
      :items-by-day-id="itemsByDayId"
      :highlighted-day-numbers="highlightedDayNumbers"
      :today-id="todayId"
      :next-item-id="nextItemId"
      :now-item-ids="nowItemIds"
      :is-expanded="isExpanded"
      :toggle="toggleDay"
      :expand-all="openAllDays"
      :collapse-all="closeAllDays"
      @add-day="emit('addDay')"
      @create-item="(dayId) => emit('createItem', dayId)"
      @select-item="(item) => emit('selectItem', item)"
    />

    <PlanHourColumn
      v-else-if="zoom === 'hour' && focusedDay"
      :day="focusedDay"
      @select-item="handleSelect"
    />

    <div
      v-else-if="zoom === 'hour' && !focusedDay"
      class="plan-tab__hour-empty"
      role="status"
    >
      <p><FieldIcon name="empty" /> No days yet</p>
      <template v-if="!readOnly">
        <p><FieldIcon name="add" /> Add a day to see it hour by hour.</p>
        <PaperButton @click="emit('addDay')">
          <FieldIcon name="add" /> Add day
        </PaperButton>
      </template>
    </div>

    <PlanTripOverview
      v-else-if="zoom === 'trip'"
      :days="adaptedDays"
      :today-id="todayId"
      @select-day="handleSelectDay"
    />

    <div
      ref="choice"
      class="plan-tab__scrubber"
      :class="{ 'plan-tab__scrubber--away': zoom !== 'day' }"
    >
      <p :id="viewLabel" class="plan-tab__view-label">Show the plan</p>
      <PaperChoice v-model="zoom" :items="VIEWS" :aria-labelledby="viewLabel" />
    </div>
  </section>
</template>

<style scoped>
.plan-tab {
  padding-inline: var(--paper-margin);
}

.plan-tab__inline-empty {
  padding-block: var(--paper-margin) var(--paper-gap);
}

.plan-tab__hour-empty {
  display: grid;
  justify-items: start;
  gap: var(--paper-gap);
  padding-block: var(--paper-margin);
}

/* The other views of the plan wait below the index. */
.plan-tab__scrubber {
  padding-block: var(--paper-gap);
  border-block-start: var(--paper-fold);
  background: var(--paper-bg);
}

/* The way back to the index stays in reach under a long view. */
.plan-tab__scrubber--away {
  position: sticky;
  inset-block-end: 0;
  z-index: 1;
}

/* With only a few lines, these buttons would cover the whole list. */
@container trip-body (height < 9rem) {
  .plan-tab__scrubber--away {
    position: static;
  }
}

@container trip-body (width < 9rem) {
  .plan-tab__scrubber :deep(.paper-choice) {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 3.25rem), 1fr));
  }
}

/* The words leave their line to the long view. They still name the group. */
.plan-tab__scrubber--away > .plan-tab__view-label {
  display: none;
}

.plan-tab__view-label {
  color: var(--paper-quiet);
  font: var(--paper-small);
}
</style>

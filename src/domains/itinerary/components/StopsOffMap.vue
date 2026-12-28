<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, ref, shallowRef } from 'vue'
import { Dialog, DialogPanel } from '@headlessui/vue'
import type { PersistedDay } from '@/domains/trip/models/persisted'
import { useTripContextStore } from '@/domains/trip/stores/trip-context-store'
import { isPoint, pointOf, type Point } from '@/shared/point'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperMessage, PaperRow } from '@/shared/ui/paper'
import { rememberOpener } from '@/shared/ui/use-focus-return'
import { useItemCrud } from '../composables/use-item-crud'
import type { PersistedItem } from '../models/persisted'

/**
 * One line for all stops without a pin. Each stop can say it too, but a trip with ten
 * such stops would then show ten warnings.
 */
const props = defineProps<{
  days: readonly PersistedDay[]
  itemsByDayId: ReadonlyMap<string, readonly PersistedItem[]>
}>()

const PlaceOnMap = defineAsyncComponent(
  () => import('@/domains/map/components/PlaceOnMap.vue'),
)
const context = useTripContextStore()
const crud = useItemCrud()
const { error } = crud

interface StopOffMap {
  readonly day: PersistedDay
  readonly item: PersistedItem
}

/** A rest needs no place, and nobody goes to a skipped stop. */
const needsPlace = ({ location, type, skipped }: PersistedItem): boolean =>
  !isPoint(location) && type !== 'rest' && skipped !== true
const stops = computed<readonly StopOffMap[]>(() =>
  props.days.flatMap((day) =>
    (props.itemsByDayId.get(day.id) ?? [])
      .filter(needsPlace)
      .map((item) => ({ day, item })),
  ),
)

const isOpen = ref(false)
const placing = shallowRef<StopOffMap>()
const panel = ref<HTMLElement>()
let giveFocusBack = (): void => {}

/** The map starts at the other stops of the day, because this one is near them. */
const around = computed<readonly Point[]>(() => {
  const pointsOf = (items: readonly PersistedItem[]) =>
    items.map(({ location }) => pointOf(location)).filter(isPoint)
  const dayId = placing.value?.day.id
  const sameDay = pointsOf(props.itemsByDayId.get(dayId ?? '') ?? [])
  return sameDay.length > 0
    ? sameDay
    : [
        ...pointsOf(context.items),
        ...context.destinations.map(pointOf).filter(isPoint),
      ]
})

function open(): void {
  giveFocusBack = rememberOpener()
  error.value = null
  // One stop needs no list.
  placing.value = stops.value.length === 1 ? stops.value[0] : undefined
  isOpen.value = true
}

function close(): void {
  isOpen.value = false
  placing.value = undefined
  giveFocusBack()
}

async function showList(): Promise<void> {
  const previous = placing.value?.item.id
  placing.value = undefined
  await nextTick()
  const buttons =
    panel.value?.querySelectorAll<HTMLButtonElement>('[data-stop]')
  const stop =
    buttons && [...buttons].find((button) => button.dataset.stop === previous)
  const target = stop ?? panel.value?.querySelector<HTMLElement>('button')
  target?.focus()
}

/** One step back: from the map to the list, and from the list to the plan. */
function goBack(): void {
  if (placing.value && stops.value.length > 1) void showList()
  else close()
}

async function save({ lat, lng }: Point): Promise<void> {
  if (!placing.value) return
  const { id, name, location } = placing.value.item
  try {
    await crud.updateItem({
      id,
      location: { ...location, name: location?.name || name, lat, lng },
    })
  } catch {
    // The window shows the text of the error, and the stop stays in the list.
    return showList()
  }
  if (stops.value.length === 0) close()
  else await showList()
}
</script>

<template>
  <button v-if="stops.length > 0" type="button" class="off-map" @click="open">
    <FieldIcon name="pin" />
    <span v-if="stops.length === 1">
      <bdi>{{ stops[0].item.name }}</bdi> is not on the map.
    </span>
    <span v-else>{{ stops.length }} stops are not on the map.</span>
    <FieldIcon name="next" />
  </button>

  <Dialog
    :open="isOpen"
    class="off-map-window"
    aria-label="Stops that are not on the map"
    @close="goBack"
  >
    <div class="off-map-window__scrim" aria-hidden="true" />
    <div class="paper-window__frame">
      <DialogPanel
        class="paper-window paper-window--placed"
        :class="{ 'off-map-window__map': placing }"
      >
        <PlaceOnMap
          v-if="placing && context.trip"
          :key="placing.item.id"
          :name="placing.item.location?.name || placing.item.name"
          :slug="context.trip.slug"
          :around="around"
          @take="save"
          @back="goBack"
        />
        <div v-else ref="panel" class="off-map-window__list">
          <header>
            <h2>Not on the map</h2>
            <PaperButton
              kind="quiet"
              class="paper-edge"
              aria-label="Close"
              @click="close"
            >
              <FieldIcon name="close" />
            </PaperButton>
          </header>
          <PaperMessage v-if="error" kind="alert">{{ error }}</PaperMessage>
          <p>Choose a stop and show its place.</p>
          <div class="paper-body off-map-window__rows">
            <PaperRow
              v-for="stop in stops"
              :key="stop.item.id"
              :data-stop="stop.item.id"
              :label="`Day ${stop.day.day_number}`"
              :name="stop.item.name"
              :time="stop.item.time_start"
              @click="placing = stop"
            />
          </div>
        </div>
      </DialogPanel>
    </div>
  </Dialog>
</template>

<style scoped>
.off-map {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
  inline-size: 100%;
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  color: var(--paper-ink);
  font: var(--paper-text);
  text-align: start;
  cursor: pointer;
}

.off-map > span {
  flex: 1;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}

.off-map > svg {
  flex: none;
  inline-size: var(--space-5);
  block-size: var(--space-5);
}
</style>

<style>
/* The dialog renders in the body of the page, so a scoped rule does not reach it. */
.off-map-window,
.off-map-window__scrim {
  position: fixed;
  inset: 0;
}

.off-map-window {
  z-index: 50;
}

.off-map-window__scrim {
  background: var(--color-scrim);
}

/* The map takes all the height that the window can have. */
.off-map-window .off-map-window__map {
  height: 100%;
}

.off-map-window__list {
  display: flex;
  flex-direction: column;
  gap: var(--paper-gap);
  min-height: 0;
}

.off-map-window .off-map-window__rows {
  gap: 0;
}

/* A long name takes two lines, and they need space to the line of the row. */
.off-map-window__rows > .paper-row {
  padding-block: var(--paper-gap);
}
</style>

<script setup lang="ts">
import { appCopy } from '@/app/app-copy'
import { measure, type Finish } from '@/shared/measure' // @measure
import { finishAppCopy } from '@/app/app-update'
import { isStorageFull } from '@/shared/db/storage-full'
import { recordFault } from '@/shared/report-log'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { PaperButton, PaperWindow } from '@/shared/ui/paper'
import { clock, localDate, phoneTimeZone } from '@/shared/clock'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { addDaysISO } from '@/domains/itinerary/utils/date-iso'
import { AttachmentService } from '@/domains/booking/services/AttachmentService'
import {
  checkFlightFiles,
  type FlightFiles,
} from '@/domains/booking/services/flight-files'
import { useMapCoreStore } from '../stores/use-map-core'
import { selectArea } from '../services/saved-area'
import {
  restoreMap,
  saveMap,
  removeMap,
  type SavedMap,
} from '../services/saved-map'
import { AreaTooLarge, TemporaryFailure } from '../services/tile-download'
import SaveMapLine from './SaveMapLine.vue'
import SaveMapPanel, { type SaveMapState } from './SaveMapPanel.vue'

const props = defineProps<{
  trip: FullTrip
  paper?: boolean
  /** Another page has its own button and needs only the panel. */
  panelOnly?: boolean
  /** The place below the map for the line. Without the map there is none yet. */
  space?: HTMLElement | null
}>()
const core = useMapCoreStore()
const isOpen = ref(false)
const map = shallowRef<SavedMap | null>()
const state = shallowRef<SaveMapState>({ kind: 'size' })
const detail = ref<13 | 14>(14)
const confirming = ref(false)
const files = shallowRef<FlightFiles | null>(null)
const checked = ref(0)
const tripId = props.trip.trip.id
const time = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const tripTime = computed(() => {
  const stamp = Date.parse(props.trip.trip.updated_at)
  return Number.isFinite(stamp) ? time.format(stamp) : null
})
const title = computed(
  () =>
    props.trip.destinations.map((d) => d.name).join(' · ') ||
    props.trip.trip.name,
)
const area = computed(() => {
  const { days, items, pins, destinations } = props.trip
  return selectArea(
    days.map((day) => ({
      items: items.filter((item) => item.day_id === day.id),
    })),
    pins?.map((pin) => pin.location),
    destinations,
    detail.value,
  )
})
const covered = computed(() => {
  if (!map.value) return false
  const keys = new Set(map.value.tiles)
  return (
    area.value.tiles.length > 0 &&
    area.value.tiles.every((key) => keys.has(key))
  )
})
const soon = computed(() => {
  const today = localDate(clock.now(), phoneTimeZone())
  const { start_date, end_date } = props.trip.trip
  return (
    !!start_date &&
    today <= (end_date || start_date) &&
    start_date <= addDaysISO(today, 14)
  )
})
const label = computed(() =>
  state.value.kind === 'progress'
    ? 'Saving map'
    : map.value
      ? 'Saved map'
      : 'Save map',
)

let controller: AbortController | undefined
// #measure
let flight: Finish | undefined
if (measure) {
  watch(
    () =>
      isOpen.value &&
      state.value.kind === 'saved' &&
      covered.value &&
      appCopy.value === 'saved' &&
      files.value &&
      !files.value.missing.length &&
      !files.value.notReady.length,
    (ready) => {
      if (ready) {
        flight?.()
        flight = undefined
      }
    },
    { flush: 'post' },
  )
}
// #end-measure
onBeforeUnmount(() => controller?.abort())

function showMap(copy: SavedMap | null) {
  map.value = copy
  detail.value = copy?.maxZoom ?? 14
  state.value = copy ? { kind: 'saved', map: copy } : { kind: 'size' }
}
void restoreMap(tripId).then(showMap)

// The storage warning can remove this map without closing the trip editor.
function onRemoved(event: Event) {
  if (map.value?.cache === (event as CustomEvent<string>).detail) showMap(null)
}
window.addEventListener('tabiki:map-removed', onRemoved)
onBeforeUnmount(() =>
  window.removeEventListener('tabiki:map-removed', onRemoved),
)

let visit = 0
let check = 0
let canRetry = false
async function checkFiles() {
  if (!isOpen.value) return
  const run = ++check
  const isStopped = () => !isOpen.value || run !== check
  checked.value = 0
  files.value = null
  const attachments = new AttachmentService()
  const answer = await checkFlightFiles(props.trip.booking_attachments ?? [], {
    read: (path) => attachments.readTicket(path),
    prepare: async (ticket) => {
      if (isStopped()) return false
      const { prepareTicket } =
        await import('@/domains/booking/services/pdf-ticket')
      return !isStopped() && prepareTicket(ticket)
    },
    progress: (count) => (checked.value = count),
    isStopped,
  })
  if (answer) files.value = answer
}
onBeforeUnmount(() => {
  isOpen.value = false
  ++check
})

// Each open window gets one more try when the signal comes back.
watch(
  () => core.isOnline,
  (isOnline) => {
    if (!isOpen.value || !isOnline || !canRetry) return
    if (!files.value?.notReady.length) return
    canRetry = false
    void checkFiles()
  },
)

// A trip edit can bring back new copies of the same files in a different order.
function fileList(list: FullTrip['booking_attachments']) {
  return (list ?? [])
    .map((file) =>
      JSON.stringify([
        file.id,
        file.file_path,
        file.filename,
        file.mime_type,
        file.size_bytes,
        file.created_at,
      ]),
    )
    .sort()
    .join('\n')
}

watch(
  () => props.trip.booking_attachments,
  (list, previous) => {
    if (isOpen.value && map.value && fileList(list) !== fileList(previous))
      void checkFiles()
  },
)

async function open() {
  const opened = ++visit
  confirming.value = false
  isOpen.value = true
  canRetry = true
  // This window promises flight mode, and that needs the copy of the app itself.
  finishAppCopy()
  if (!map.value || controller) return
  flight = measure?.('flight.ready') // @measure
  const current = state.value
  const run = ++check
  checked.value = 0
  files.value = null
  const verified = await restoreMap(tripId, 'bodies')
  // A previous visit must not change this map. A file edit can start its
  // own check while the current visit still waits for the map.
  if (!isOpen.value || opened !== visit || state.value !== current) return
  showMap(verified)
  if (verified && run === check) await checkFiles()
}
/** The line comes with the map, so the page can keep its room before that. */
const lineIsComing = computed(
  () => map.value === undefined && soon.value && area.value.tiles.length > 0,
)
defineExpose({ open, map, label, lineIsComing })

function estimate(zoom: 13 | 14) {
  detail.value = zoom
  state.value = { kind: 'size' }
}

async function save() {
  if (controller || map.value === undefined) return
  flight = measure?.('flight.ready') // @measure
  const pending = new AbortController()
  controller = pending
  state.value = { kind: 'progress', completed: 0 }
  try {
    const saved = await saveMap(tripId, area.value, {
      signal: pending.signal,
      sized: (checked) => {
        state.value = { kind: 'progress', completed: 0, checked }
      },
      progress: (completed, _total, bytes) => {
        state.value = { kind: 'progress', completed, bytes }
      },
    })
    showMap(saved)
    void checkFiles()
  } catch (error) {
    const previous = map.value ?? undefined
    if (!pending.signal.aborted) recordFault('fault:mapSave')
    if (pending.signal.aborted) state.value = { kind: 'cancelled', previous }
    else if (error instanceof AreaTooLarge) state.value = { kind: 'too-large' }
    else if (isStorageFull(error)) state.value = { kind: 'no-space', previous }
    else if (error instanceof TemporaryFailure || !core.isOnline)
      state.value = { kind: 'lost', previous }
    else state.value = { kind: 'failed', previous }
  } finally {
    controller = undefined
  }
}

async function remove() {
  if (!map.value) return
  try {
    await removeMap(map.value)
    showMap(await restoreMap(tripId))
  } catch {
    state.value = { kind: 'failed', previous: map.value }
  }
  confirming.value = false
}
</script>

<template>
  <Teleport v-if="!panelOnly && space !== null" :to="space" :disabled="!space">
    <!-- Keep the line in the tree before the signal goes. The button has its own words. -->
    <p class="paper" role="status" aria-atomic="true">
      <template v-if="map === null && (!core.isOnline || paper)">
        Your stops stay on the map without a signal.
      </template>
      <template v-else-if="map && !core.isOnline">
        No signal. You see your saved map.
      </template>
    </p>
    <SaveMapLine
      v-if="
        map === null && core.isOnline && !paper && soon && area.tiles.length
      "
      :text="state.kind === 'progress' ? 'Saving map' : undefined"
      @click="open"
    />
  </Teleport>
  <Teleport to="body">
    <PaperWindow
      v-if="isOpen"
      open
      title="Map without a signal"
      @close="isOpen = false"
    >
      <SaveMapPanel
        :area="area"
        :area-name="title"
        :state="state"
        @save="save"
        @cancel="controller?.abort()"
        @smaller="estimate(13)"
        @remove="confirming = true"
      >
        <template #details>
          <div class="trip-check">
            <p v-if="tripTime">
              Trip saved
              <time :datetime="trip.trip.updated_at">{{ tripTime }}</time>
            </p>
            <p v-else>Tabiki does not know when you saved it.</p>
            <div role="status">
              <p v-if="!files">
                Checking the map and booking files…
                <!-- A screen reader would read each new number aloud. -->
                <span v-if="checked" aria-hidden="true">
                  {{ checked }} of {{ trip.booking_attachments?.length }}
                </span>
              </p>
              <template
                v-else-if="files.missing.length || files.notReady.length"
              >
                <p v-if="files.missing.length">
                  Missing files: {{ files.missing.join(', ') }}
                </p>
                <p v-if="files.notReady.length">
                  These tickets may show an empty page without a signal:
                  {{ files.notReady.join(', ') }}. Download them before you
                  travel.
                </p>
              </template>
              <p v-else-if="!covered">Some stops are outside the saved map.</p>
              <!-- Without its own copy, the app does not start without a signal. -->
              <p v-else-if="appCopy === 'saving'">
                Tabiki saves itself on this device. Keep it open and stay online
                for a moment.
              </p>
              <p v-else-if="appCopy === 'none'">
                This browser cannot keep Tabiki for use without a signal.
              </p>
              <p v-else>Ready for flight mode</p>
            </div>
            <PaperButton @click="estimate(14)">Save again</PaperButton>
          </div>
        </template>
        <template v-if="confirming" #confirm>
          <p>Remove the saved map from this phone?</p>
          <PaperButton kind="primary" @click="confirming = false">
            Keep map
          </PaperButton>
          <PaperButton class="remove" @click="remove">Remove map</PaperButton>
        </template>
      </SaveMapPanel>
    </PaperWindow>
  </Teleport>
</template>

<style scoped>
.paper {
  color: var(--paper-quiet);
}
.trip-check {
  display: grid;
  gap: var(--paper-gap);
  padding-block-start: var(--paper-margin);
  border-block-start: var(--paper-fold);
}
time {
  color: var(--paper-quiet);
}
.remove {
  color: var(--paper-pen);
}
</style>

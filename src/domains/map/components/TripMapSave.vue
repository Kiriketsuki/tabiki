<script setup lang="ts">
import { appCopy } from '@/app/app-copy'
import { isStorageFull } from '@/shared/db/storage-full'
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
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
import SaveMapPanel, { type SaveMapState } from './SaveMapPanel.vue'

const props = defineProps<{
  trip: FullTrip
  paper?: boolean
  /** Another page has its own button and needs only the panel. */
  panelOnly?: boolean
}>()
const core = useMapCoreStore()
const dialog = ref<HTMLDialogElement>()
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

let check = 0
async function checkFiles() {
  const run = ++check
  checked.value = 0
  files.value = null
  const attachments = new AttachmentService()
  const answer = await checkFlightFiles(props.trip.booking_attachments ?? [], {
    read: (path) => attachments.readAttachment(path),
    prepare: async (ticket) =>
      (await import('@/domains/booking/services/pdf-ticket')).prepareTicket(
        ticket,
      ),
    progress: (count) => (checked.value = count),
    isStopped: () => run !== check,
  })
  if (answer) files.value = answer
}
onBeforeUnmount(() => ++check)

// With the signal back, the app can get the font maps that a PDF still needs.
watch(
  () => core.isOnline,
  (isOnline) => {
    if (isOnline && files.value?.notReady.length) void checkFiles()
  },
)

watch(
  () => props.trip,
  () => {
    if (dialog.value?.open && map.value) void checkFiles()
  },
)

async function open() {
  confirming.value = false
  dialog.value?.showModal()
  if (!map.value || controller) return
  const current = state.value
  ++check
  checked.value = 0
  files.value = null
  const verified = await restoreMap(tripId, 'bodies')
  if (state.value !== current) return
  showMap(verified)
  if (verified) await checkFiles()
}
defineExpose({ open, map, label })

function estimate(zoom: 13 | 14) {
  detail.value = zoom
  state.value = { kind: 'size' }
}

async function save() {
  if (controller || map.value === undefined) return
  const pending = new AbortController()
  controller = pending
  state.value = { kind: 'progress', completed: 0 }
  try {
    const saved = await saveMap(tripId, area.value, {
      signal: pending.signal,
      progress: (completed, _total, bytes) => {
        state.value = { kind: 'progress', completed, bytes }
      },
    })
    showMap(saved)
    void checkFiles()
  } catch (error) {
    const previous = map.value ?? undefined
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
  <template v-if="panelOnly" />
  <template v-else-if="map === null">
    <p v-if="!core.isOnline || paper" class="paper" role="status">
      Your stops stay on the map without a signal.
    </p>
    <button
      v-else-if="soon && area.tiles.length"
      type="button"
      class="reminder"
      @click="open"
    >
      <FieldIcon name="download" />{{
        state.kind === 'progress'
          ? 'Saving map'
          : 'Save the map for use without a signal'
      }}
    </button>
  </template>
  <p v-else-if="map && !core.isOnline" class="paper" role="status">
    No signal. You see your saved map.
  </p>
  <Teleport to="body">
    <dialog ref="dialog" aria-label="Map without a signal">
      <SaveMapPanel
        :area="area"
        :area-name="title"
        :state="state"
        @save="save"
        @cancel="controller?.abort()"
        @smaller="estimate(13)"
        @remove="confirming = true"
      >
        <template #close>
          <button
            class="close"
            type="button"
            aria-label="Close"
            @click="dialog?.close()"
          >
            <FieldIcon name="close" />
          </button>
        </template>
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
            <button class="again" type="button" @click="estimate(14)">
              Save again
            </button>
          </div>
        </template>
        <template v-if="confirming" #confirm>
          <p>Remove the saved map from this phone?</p>
          <button type="button" @click="confirming = false">Keep map</button>
          <button type="button" @click="remove">Remove map</button>
        </template>
      </SaveMapPanel>
    </dialog>
  </Teleport>
</template>

<style scoped>
dialog {
  margin: auto;
  width: min(29rem, calc(100% - var(--space-6)));
  max-height: calc(100dvh - var(--space-6));
  padding: 0;
  border: 0;
  border-radius: var(--radius-modal);
  color: var(--color-ink);
  background: var(--color-surface);
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: var(--color-scrim);
}
button {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap-target);
  cursor: pointer;
  font-weight: 600;
  color: var(--color-accent-primary);
  touch-action: manipulation;
}
.close {
  justify-content: center;
  margin-inline-start: auto;
  min-width: var(--tap-target);
  color: var(--color-ink);
}
.reminder,
.paper {
  font-size: var(--text-sm);
  line-height: 1.3;
  margin-top: var(--space-2);
  border-top: 1px dashed var(--color-rule);
  text-align: start;
}
.paper {
  padding-top: var(--space-2);
  color: var(--color-pencil);
}
.trip-check {
  border-top: 1px dashed var(--color-rule);
  margin-top: var(--space-4);
  padding-top: var(--space-3);
}
time {
  font-family: var(--font-mono);
  color: var(--color-pencil);
  font-size: var(--text-sm);
}
.again {
  margin-top: var(--space-2);
  justify-content: center;
  width: 100%;
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-stamp);
}
</style>

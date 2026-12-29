<script setup lang="ts">
import { computed } from 'vue'
import { isPhoneApp } from '@/shared/phone-app'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import { MAX_TILES, type SavedArea } from '../services/saved-area'
import { MAX_BYTES } from '../services/tile-download'
import type { SavedMap } from '../services/saved-map'

type MapSummary = Pick<
  SavedMap,
  'persistent' | 'savedAt' | 'storageBytes' | 'downloadBytes' | 'tiles'
>
export type SaveMapState =
  | { kind: 'size' | 'too-large' }
  | { kind: 'progress'; completed: number; bytes?: number; checked?: number }
  | { kind: 'saved'; map: MapSummary }
  | {
      kind: 'cancelled' | 'no-space' | 'lost' | 'failed'
      previous?: MapSummary
    }

const props = defineProps<{
  area: SavedArea
  areaName: string
  state: SaveMapState
}>()
const emit = defineEmits<{ save: []; cancel: []; smaller: []; remove: [] }>()
// Older phone apps marked every map as permanent.
const inApp = isPhoneApp()
const saved = computed(() =>
  props.state.kind === 'saved' ? props.state.map : null,
)
const count = computed(
  () => saved.value?.tiles.length ?? props.area.tiles.length,
)
const previous = computed(() =>
  'previous' in props.state ? props.state.previous : null,
)
const excessive = computed(() => props.area.tooLarge || count.value > MAX_TILES)
const large = computed(
  () => excessive.value || props.state.kind === 'too-large',
)
const canReduce = computed(
  () => props.area.maxZoom === 14 && props.area.stops.length > 0,
)
const completed = computed(() =>
  props.state.kind === 'progress'
    ? Math.max(0, Math.min(count.value, props.state.completed))
    : 0,
)
const formatTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
})
const number = new Intl.NumberFormat('en')
function size(bytes: number, estimate = false) {
  const mb = bytes / 1_000_000
  if (mb > 0 && mb < 1) return 'Under 1 MB'
  return (estimate ? 'About ' : '') + number.format(Math.round(mb)) + ' MB'
}
</script>

<template>
  <section class="save-panel" aria-label="Map without a signal">
    <header class="part">
      <h2>
        <bdi>{{ areaName }}</bdi>
      </h2>
      <p v-if="count && area.stops.length && (!large || saved)">
        {{ area.maxZoom === 13 ? 'Less detail' : 'Street detail' }} within 2 km
        of each stop and an overview between stops.
      </p>
      <p v-else-if="count && !large">An overview of your destinations.</p>
    </header>

    <div aria-live="polite" aria-atomic="true">
      <template v-if="saved">
        <h3><FieldIcon name="check" /> Map saved</h3>
        <time :datetime="saved.savedAt">{{
          formatTime.format(new Date(saved.savedAt))
        }}</time>
      </template>
      <p v-else-if="!count">Add a stop with a place on the map first.</p>
      <template v-else-if="state.kind === 'progress'">
        <div class="row">
          <strong v-if="!completed">
            Checking the size, {{ state.checked ?? 0 }} of {{ count }}
          </strong>
          <template v-else>
            <strong>{{
              completed === count ? 'Checking the map' : 'Saving map'
            }}</strong>
            <span>{{ Math.floor((100 * completed) / count) }}%</span>
          </template>
        </div>
        <progress
          :aria-label="completed ? 'Map saved' : 'Sizes checked'"
          :value="completed || (state.checked ?? 0)"
          :max="count"
        />
        <!-- Nothing comes during the check. The words keep their line. -->
        <p>
          {{
            completed
              ? `${size(state.bytes ?? 0)} downloaded`
              : 'The download starts after that.'
          }}
        </p>
      </template>
      <template v-else-if="large">
        <h3 class="warning"><FieldIcon name="warning" /> Area too large</h3>
        <p v-if="canReduce">Save the same stops with less street detail.</p>
        <p v-else>Save a shorter trip with fewer stops.</p>
      </template>
      <template v-else-if="state.kind === 'lost'">
        <p>The signal is gone. Tabiki saved nothing. Try again.</p>
      </template>
      <template v-else-if="state.kind === 'failed'">
        <p>This phone could not save the map. Try again.</p>
      </template>
      <template v-else-if="state.kind === 'no-space'">
        <h3 class="warning"><FieldIcon name="warning" /> Not enough space</h3>
        <p>Free space on this phone before you try again.</p>
      </template>
      <h3 v-else-if="state.kind === 'cancelled'">
        <FieldIcon name="close" /> Save cancelled
      </h3>
      <p v-if="previous">
        Your map from
        <time :datetime="previous.savedAt">{{
          formatTime.format(new Date(previous.savedAt))
        }}</time>
        is still on this phone.
      </p>
    </div>

    <template v-if="count && (saved || (!large && state.kind !== 'progress'))">
      <dl>
        <div>
          <dt>{{ saved ? 'Downloaded' : 'Download' }}</dt>
          <dd>
            {{ size(saved?.downloadBytes ?? area.downloadBytes, !saved) }}
          </dd>
        </div>
        <div>
          <dt>On this phone</dt>
          <dd>{{ size(saved?.storageBytes ?? area.storageBytes, !saved) }}</dd>
        </div>
      </dl>
      <small v-if="!saved">It can need a little more space.</small>
    </template>
    <p v-if="saved && (inApp || !saved.persistent)">
      This phone may remove the map to free space.
      <template v-if="!inApp">
        Add Tabiki to your Home Screen to keep it safer.
      </template>
    </p>

    <slot v-if="saved" name="details" />
    <footer v-if="!saved && count && (!large || canReduce)" class="part">
      <PaperButton v-if="state.kind === 'progress'" @click="emit('cancel')">
        Cancel
      </PaperButton>
      <PaperButton v-else-if="large" kind="primary" @click="emit('smaller')">
        Use less detail
      </PaperButton>
      <slot v-else name="confirm">
        <small>
          OpenFreeMap sees the areas you request. The download limit is
          <span class="limit">{{ size(MAX_BYTES) }}</span
          >.
        </small>
        <PaperButton kind="primary" class="primary" @click="emit('save')">
          <FieldIcon name="download" />{{
            ['no-space', 'lost', 'failed'].includes(state.kind)
              ? 'Try again'
              : 'Save map'
          }}
        </PaperButton>
        <PaperButton
          v-if="state.kind === 'no-space' && previous"
          @click="emit('remove')"
        >
          Remove saved map
        </PaperButton>
      </slot>
    </footer>
  </section>
</template>

<style scoped>
.save-panel {
  display: grid;
  gap: var(--paper-margin);
}
/* PaperWindow lays out its own header and footer, so these need a class. */
.save-panel > .part,
[aria-live]:not(:empty) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--paper-gap);
  align-items: stretch;
}
h2,
h3,
strong {
  font: var(--paper-text);
  font-weight: 700;
}
h3 {
  display: flex;
  align-items: center;
  gap: var(--paper-gap);
}
.warning {
  color: var(--paper-pen);
}
time {
  color: var(--paper-quiet);
}
.limit {
  white-space: nowrap;
}
.row,
dl > div {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 var(--paper-margin);
}
dl > div {
  padding-block: var(--paper-gap);
  border-block-start: var(--paper-line);
}
dt {
  color: var(--paper-quiet);
}
progress {
  display: block;
  inline-size: 100%;
  block-size: var(--paper-gap);
  appearance: none;
  border: 0;
  background: var(--paper-rule);
}
progress::-webkit-progress-bar {
  background: var(--paper-rule);
}
progress::-webkit-progress-value {
  background: var(--paper-ink);
}
progress::-moz-progress-bar {
  background: var(--paper-ink);
}
</style>

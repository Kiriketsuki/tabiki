<script setup lang="ts">
import { computed } from 'vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { MAX_TILES, type SavedArea } from '../services/saved-area'
import { MAX_BYTES } from '../services/tile-download'
import type { SavedMap } from '../services/saved-map'

type MapSummary = Pick<
  SavedMap,
  'persistent' | 'savedAt' | 'storageBytes' | 'downloadBytes' | 'tiles'
>
export type SaveMapState =
  | { kind: 'size' | 'too-large' }
  | { kind: 'progress'; completed: number; bytes?: number }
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
  <section class="save-panel" aria-label="Offline map">
    <header>
      <div class="caption">
        <FieldIcon name="map" /> Offline map
        <slot name="close" />
      </div>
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
        <h3 class="success"><FieldIcon name="check" /> Map saved</h3>
        <time :datetime="saved.savedAt">{{
          formatTime.format(new Date(saved.savedAt))
        }}</time>
      </template>
      <p v-else-if="!count">
        Add a stop or destination with coordinates to save a map.
      </p>
      <template v-else-if="state.kind === 'progress'">
        <div class="caption">
          <strong>{{
            !completed
              ? 'Checking the size'
              : completed === count
                ? 'Checking the map'
                : 'Saving map'
          }}</strong>
          <span class="count"
            >{{ Math.floor((100 * completed) / count) }}%</span
          >
        </div>
        <progress aria-label="Map saved" :value="completed" :max="count" />
        <p>{{ size(state.bytes ?? 0) }} downloaded</p>
      </template>
      <template v-else-if="large">
        <h3 class="warning"><FieldIcon name="warning" /> Area too large</h3>
        <p v-if="canReduce">Save the same stops with less street detail.</p>
        <p v-else>Save a shorter trip with fewer stops.</p>
      </template>
      <template v-else-if="state.kind === 'lost'">
        <p>The signal was lost. Nothing was saved. Try again.</p>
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
      <p v-if="!saved" class="note">It can need a little more space.</p>
    </template>
    <aside v-if="saved && !saved.persistent">
      <FieldIcon name="warning" />
      <p>
        This phone may remove the map to free space. Add Tabiki to your Home
        Screen to keep it safer.
      </p>
    </aside>

    <slot v-if="saved" name="details" />
    <footer v-if="!saved && count && (!large || canReduce)">
      <button
        v-if="state.kind === 'progress'"
        type="button"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button
        v-else-if="large"
        type="button"
        class="primary"
        @click="emit('smaller')"
      >
        Use less detail
      </button>
      <slot v-else name="confirm">
        <p class="note">
          OpenFreeMap sees the areas you request. The download limit is
          <span class="limit">{{ size(MAX_BYTES) }}</span
          >.
        </p>
        <button type="button" class="primary" @click="emit('save')">
          <FieldIcon name="download" />{{
            ['no-space', 'lost', 'failed'].includes(state.kind)
              ? 'Try again'
              : 'Save map'
          }}
        </button>
        <button
          v-if="state.kind === 'no-space' && previous"
          type="button"
          @click="emit('remove')"
        >
          Remove saved map
        </button>
      </slot>
    </footer>
  </section>
</template>

<style scoped>
.save-panel {
  max-inline-size: 29rem;
  min-inline-size: 0;
  padding: var(--space-5);
  color: var(--color-ink);
  background: var(--color-surface);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-modal);
  box-shadow: var(--shadow-sm);
  font: var(--text-base)/1.4 var(--font-body);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
header {
  padding-block-end: var(--space-4);
  border-bottom: 1px dashed var(--color-rule);
}
.caption,
h3,
button,
aside {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.caption {
  flex-wrap: wrap;
  color: var(--color-pencil);
  font-weight: 600;
}
.caption :deep(svg),
h3 :deep(svg),
aside :deep(svg) {
  font-size: var(--text-2xl);
}
header :deep(svg) {
  color: var(--color-accent-primary);
}
.count {
  margin-inline-start: auto;
}
.limit {
  white-space: nowrap;
}
h2 {
  font-size: var(--text-2xl);
  margin-block: var(--space-3) var(--space-1);
}
h3 {
  font: 600 var(--text-lg)/1.3 var(--font-body);
  margin-block-end: var(--space-1);
}
.success :deep(svg) {
  color: var(--color-accent-success);
}
.warning :deep(svg),
aside :deep(svg) {
  color: var(--color-accent-danger);
}
[aria-live]:not(:empty),
dl,
aside,
footer {
  margin-block-start: var(--space-4);
}
p + p {
  margin-block-start: var(--space-2);
}
time,
.note {
  color: var(--color-pencil);
  font-size: var(--text-sm);
}
time {
  font-family: var(--font-mono);
}
dl > div {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: var(--space-2);
}
dl > div + div {
  margin-top: var(--space-2);
}
dt {
  display: flex;
  align-items: baseline;
  flex: 1;
  gap: var(--space-2);
}
dt::after {
  content: '';
  flex: 1;
  border-bottom: 1px dotted var(--color-rule);
}
dd {
  margin-inline-start: auto;
  font-weight: 600;
}
dl + p {
  margin-top: var(--space-1);
}
aside {
  align-items: flex-start;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-rule);
}
progress {
  display: block;
  width: 100%;
  height: var(--space-2);
  margin: var(--space-2) 0;
  appearance: none;
  border: 0;
  background: var(--color-border);
}
progress::-webkit-progress-bar {
  background: var(--color-border);
}
progress::-webkit-progress-value {
  background: var(--color-accent-info);
}
progress::-moz-progress-bar {
  background: var(--color-accent-info);
}
footer {
  display: grid;
  gap: var(--space-3);
}
button,
footer :slotted(button) {
  width: 100%;
  min-height: var(--tap-target);
  justify-content: center;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-stamp);
  border: 1px solid var(--color-ink-dim);
  color: var(--color-ink);
  font-weight: 600;
  cursor: pointer;
  touch-action: manipulation;
}
.primary {
  background: var(--color-accent-primary);
  border-color: transparent;
  color: var(--color-on-accent);
}
button:active {
  opacity: 0.8;
}
@media (hover: hover) and (pointer: fine) {
  button:hover {
    text-decoration: underline;
  }
}
</style>

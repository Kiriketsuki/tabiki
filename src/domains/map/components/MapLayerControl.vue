<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton, PaperField } from '@/shared/ui/paper'
import './map-tools.css'
import { computed, nextTick, ref, useId, watch } from 'vue'
import {
  stayInCard,
  useDismissibleOverlay,
} from '@/domains/map/composables/use-dismissible-overlay'

const SESSION_KEY = 'trkip:map-layer-control:expanded'

function readSessionExpanded(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === '1'
  } catch {
    return false
  }
}

function writeSessionExpanded(value: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(SESSION_KEY, value ? '1' : '0')
  } catch {
    // ignore
  }
}

type MapLayerCategory = {
  readonly value: string
  readonly label: string
}

type HeatmapMode = 'discovery' | 'coverage'

type SearchState =
  | 'idle'
  | 'loading'
  | 'results'
  | 'empty'
  | 'offline'
  | 'limited'
  | 'error'

type PoiSearchSubmission = {
  readonly query: string
  readonly category: string
  readonly layers: {
    readonly poi: boolean
    readonly heatmap: boolean
    readonly streetLevel: boolean
  }
}

const props = withDefaults(
  defineProps<{
    readonly poiEnabled: boolean
    readonly heatmapEnabled: boolean
    readonly heatmapMode: HeatmapMode
    readonly streetLevelEnabled: boolean
    readonly searchQuery: string
    readonly selectedCategory: string
    readonly categories?: readonly MapLayerCategory[]
    readonly disabled?: boolean
    readonly saveLabel?: string
    /** Shows only the button while a map card needs the space. */
    readonly suspended?: boolean
    readonly results?: readonly {
      readonly id: string
      readonly name: string
      readonly category: string
      readonly lat: number
      readonly lng: number
      readonly distance?: string
    }[]
    readonly resultsLoading?: boolean
    readonly hasSearched?: boolean
    readonly lastSearchState?: SearchState
  }>(),
  {
    categories: () => [
      { value: 'all', label: 'All places' },
      { value: 'food', label: 'Food and drink' },
      { value: 'sights', label: 'Sights' },
      { value: 'shopping', label: 'Shopping' },
      { value: 'transit', label: 'Trains and buses' },
      { value: 'stay', label: 'Hotels' },
    ],
    disabled: false,
    suspended: false,
    saveLabel: undefined,
    results: () => [],
    resultsLoading: false,
    hasSearched: false,
    lastSearchState: 'idle',
  },
)

const emit = defineEmits<{
  (event: 'update:poiEnabled', value: boolean): void
  (event: 'update:heatmapEnabled', value: boolean): void
  (event: 'update:heatmapMode', value: HeatmapMode): void
  (event: 'update:streetLevelEnabled', value: boolean): void
  (event: 'update:searchQuery', value: string): void
  (event: 'update:selectedCategory', value: string): void
  (event: 'toggle-poi', value: boolean): void
  (event: 'toggle-heatmap', value: boolean): void
  (event: 'toggle-street-level', value: boolean): void
  (event: 'search', payload: PoiSearchSubmission): void
  (event: 'clear'): void
  (event: 'open-save'): void
  (event: 'expand'): void
  (event: 'zoom-in'): void
  (event: 'zoom-out'): void
  (event: 'select-result', pinId: string): void
}>()

const categories = computed(() => props.categories)

function emitToggle(
  channel: 'poi' | 'heatmap' | 'streetLevel',
  current: boolean,
): void {
  const next = !current

  if (channel === 'poi') {
    emit('update:poiEnabled', next)
    emit('toggle-poi', next)
    return
  }

  if (channel === 'heatmap') {
    emit('update:heatmapEnabled', next)
    emit('toggle-heatmap', next)
    return
  }

  emit('update:streetLevelEnabled', next)
  emit('toggle-street-level', next)
}

function updateCategory(event: Event): void {
  const target = event.target as HTMLSelectElement | null
  emit('update:selectedCategory', target?.value ?? 'all')
}

function setHeatmapMode(next: HeatmapMode): void {
  emit('update:heatmapMode', next)
}

function submitSearch(): void {
  emit('search', {
    query: props.searchQuery.trim(),
    category: props.selectedCategory,
    layers: {
      poi: props.poiEnabled,
      heatmap: props.heatmapEnabled,
      streetLevel: props.streetLevelEnabled,
    },
  })
}

function clearSearch(): void {
  emit('update:searchQuery', '')
  emit('clear')
}

const kindId = useId()
const expanded = ref<boolean>(readSessionExpanded())
const panelRef = ref<HTMLElement | null>(null)
const pill = ref<InstanceType<typeof PaperButton>>()

/** The places of an older search must not look like the answer to this one. */
const searchProblem = computed(() => {
  if (props.resultsLoading) return null
  if (props.lastSearchState === 'offline') return 'The search needs a signal.'
  if (props.lastSearchState === 'limited') {
    return 'Many searches in one minute. Wait a moment.'
  }
  if (props.lastSearchState === 'error') return 'The search did not work.'
  return null
})

const showResults = computed(
  () =>
    !searchProblem.value &&
    (props.resultsLoading ||
      props.results.length > 0 ||
      (props.hasSearched && props.lastSearchState === 'empty')),
)

const isPanelOpen = computed(() => expanded.value && !props.suspended)

// A change of text size can move a button without a new focus event.
watch(panelRef, (panel, _previous, onClose) => {
  if (!panel || typeof ResizeObserver === 'undefined') return
  const resize = new ResizeObserver(() => {
    const field = document.activeElement
    if (
      field === panel ||
      !field?.matches(':focus-visible') ||
      !panel.contains(field)
    )
      return
    const box = field.getBoundingClientRect()
    const x = box.left + box.width / 2
    const inView = (y: number) =>
      field.contains(document.elementFromPoint(x, y))
    if (inView(box.top + 1) && inView(box.bottom - 1)) return
    field.scrollIntoView({
      block: 'center',
      inline: 'nearest',
      behavior: 'instant',
    })
  })
  resize.observe(panel)
  // On its side the phone can show less of the same panel.
  const page = panel.closest('main')
  if (page) resize.observe(page)
  // Even when the panel fills its space, the words inside it can grow.
  for (const part of panel.children) resize.observe(part)
  onClose(() => resize.disconnect())
})

// The place card takes the space of the search, including its buttons.
let chosenPlace: string | undefined
function selectPlace(id: string): void {
  chosenPlace = id
  emit('select-result', id)
}

watch(
  () => props.suspended,
  async (suspended) => {
    if (suspended || !chosenPlace) return
    const id = chosenPlace
    chosenPlace = undefined
    await nextTick()
    const panel = panelRef.value
    if (!panel) return
    // The card can still have the focus while it fades out.
    const active = document.activeElement
    if (
      active &&
      active !== document.body &&
      !active.closest('[data-map-card]')
    )
      return
    const buttons = panel.querySelectorAll<HTMLButtonElement>('[data-place-id]')
    const previous = [...buttons].find(
      (button) => button.dataset.placeId === id,
    )
    const target = previous ?? panel
    target.focus()
  },
)

function expandPanel(): void {
  emit('expand')
  expanded.value = true
  writeSessionExpanded(true)
  void nextTick(() => panelRef.value?.focus())
}

async function openSave(): Promise<void> {
  await collapsePanel()
  emit('open-save')
}

/** The button takes the focus of the panel, but never the focus of another part. */
async function collapsePanel(): Promise<void> {
  const hadFocus = panelRef.value?.contains(document.activeElement)
  expanded.value = false
  writeSessionExpanded(false)
  await nextTick()
  if (hadFocus) pill.value?.$el.focus()
}

useDismissibleOverlay({
  isOpen: isPanelOpen,
  onClose: () => void collapsePanel(),
  rootRef: panelRef,
})
</script>

<template>
  <PaperButton
    v-if="!isPanelOpen"
    ref="pill"
    class="map-tools-pill paper-edge"
    kind="quiet"
    aria-label="Find a place"
    aria-expanded="false"
    data-testid="map-layer-control-pill"
    @click="expandPanel"
  >
    <FieldIcon name="search" />
  </PaperButton>

  <aside
    v-else
    ref="panelRef"
    data-closes-on-back
    class="map-tools-panel map-leaf"
    role="region"
    aria-label="Find a place"
    tabindex="-1"
    data-testid="map-layer-control"
    @keydown="stayInCard"
  >
    <header>
      <div>
        <h2>Find a place</h2>
        <small>Search the part of the map that you see.</small>
      </div>
      <PaperButton
        kind="quiet"
        class="paper-edge"
        aria-label="Close"
        data-testid="map-layer-control-collapse"
        @click="collapsePanel"
      >
        <FieldIcon name="close" />
      </PaperButton>
    </header>

    <form class="map-part" @submit.prevent="submitSearch">
      <div class="paper-fields">
        <PaperField
          :model-value="props.searchQuery"
          label="Search"
          :disabled="props.disabled"
          type="search"
          inputmode="search"
          autocomplete="off"
          spellcheck="false"
          placeholder="Name of a place or a street"
          data-testid="map-layer-control-search"
          @update:model-value="emit('update:searchQuery', $event)"
        />
        <div class="paper-field">
          <label :for="kindId">Kind of place</label>
          <select
            :id="kindId"
            :value="props.selectedCategory"
            :disabled="props.disabled"
            data-testid="map-layer-control-category"
            @change="updateCategory"
          >
            <option
              v-for="category in categories"
              :key="category.value"
              :value="category.value"
            >
              {{ category.label }}
            </option>
          </select>
        </div>
      </div>
      <div class="map-actions">
        <PaperButton
          kind="primary"
          type="submit"
          class="map-tools-panel__search"
          :disabled="props.disabled"
          data-testid="map-layer-control-search-submit"
        >
          <FieldIcon name="search" /> Search
        </PaperButton>
        <PaperButton
          :disabled="props.disabled"
          data-testid="map-layer-control-clear"
          @click="clearSearch"
        >
          Clear
        </PaperButton>
      </div>
    </form>

    <div v-if="searchProblem" class="map-actions">
      <p role="alert">{{ searchProblem }}</p>
      <PaperButton :disabled="props.disabled" @click="submitSearch">
        Try again
      </PaperButton>
    </div>

    <div class="map-part" :class="{ 'map-tools-panel__idle': !showResults }">
      <strong v-if="showResults">Results</strong>
      <ul
        v-if="showResults && !resultsLoading && results.length"
        class="paper-results"
        role="list"
      >
        <li v-for="result in results" :key="result.id" role="listitem">
          <button
            type="button"
            data-testid="map-layer-control-result-row"
            :data-place-id="result.id"
            @click="selectPlace(result.id)"
          >
            <strong>{{ result.name }}</strong>
            <small>
              {{ result.category || 'Place'
              }}<span v-if="result.distance"> · {{ result.distance }}</span>
            </small>
          </button>
        </li>
      </ul>
      <p role="status" aria-atomic="true">
        <template v-if="resultsLoading">Searching…</template>
        <small v-else-if="showResults && results.length">
          {{ results.length }} {{ results.length === 1 ? 'place' : 'places' }}
        </small>
        <span
          v-else-if="showResults"
          data-testid="map-layer-control-empty-state"
        >
          No places found.
        </span>
      </p>
      <small v-if="showResults && !resultsLoading">
        Places:
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener"
          >© OpenStreetMap contributors</a
        >.
        <a
          href="https://www.openstreetmap.org/fixthemap"
          target="_blank"
          rel="noopener"
          >Fix the map</a
        >
      </small>
    </div>

    <div class="map-part">
      <strong>Show on the map</strong>
      <div class="paper-choice map-tools-panel__choice">
        <button
          type="button"
          :disabled="props.disabled"
          :aria-pressed="props.poiEnabled"
          data-testid="map-layer-control-poi-toggle"
          @click="emitToggle('poi', props.poiEnabled)"
        >
          Places
        </button>
        <button
          type="button"
          :disabled="props.disabled"
          :aria-pressed="props.heatmapEnabled"
          data-testid="map-layer-control-heatmap-toggle"
          @click="emitToggle('heatmap', props.heatmapEnabled)"
        >
          Busy areas
        </button>
        <button
          type="button"
          :disabled="props.disabled"
          :aria-pressed="props.streetLevelEnabled"
          data-testid="map-layer-control-street-toggle"
          @click="emitToggle('streetLevel', props.streetLevelEnabled)"
        >
          Street photos
        </button>
      </div>
    </div>

    <div class="map-part">
      <strong>Zoom</strong>
      <div class="map-actions">
        <PaperButton
          :disabled="props.disabled"
          aria-label="Zoom in"
          data-testid="map-layer-control-zoom-in"
          @click="emit('zoom-in')"
        >
          <FieldIcon name="add" />
        </PaperButton>
        <PaperButton
          :disabled="props.disabled"
          aria-label="Zoom out"
          data-testid="map-layer-control-zoom-out"
          @click="emit('zoom-out')"
        >
          <FieldIcon name="minus" />
        </PaperButton>
      </div>
    </div>

    <div v-if="props.heatmapEnabled" class="map-part">
      <strong>Busy areas</strong>
      <div class="paper-choice map-tools-panel__choice">
        <button
          type="button"
          :disabled="props.disabled"
          :aria-pressed="props.heatmapMode === 'discovery'"
          data-testid="map-layer-control-heatmap-discovery"
          @click="setHeatmapMode('discovery')"
        >
          Places to find
        </button>
        <button
          type="button"
          :disabled="props.disabled"
          :aria-pressed="props.heatmapMode === 'coverage'"
          data-testid="map-layer-control-heatmap-coverage"
          @click="setHeatmapMode('coverage')"
        >
          Your stops
        </button>
      </div>
    </div>

    <slot />

    <div v-if="saveLabel" class="map-part">
      <strong>Without a signal</strong>
      <PaperButton @click="openSave">
        <FieldIcon name="download" />{{ saveLabel }}
      </PaperButton>
    </div>
  </aside>
</template>

<style scoped>
.map-tools-pill {
  pointer-events: auto;
}

.map-tools-panel {
  align-self: start;
  inline-size: min(100%, calc(8 * var(--paper-hit)));
  max-block-size: 100%;
  overflow-y: auto;
}

/* The live line must exist before the first search. */
.map-tools-panel__idle {
  position: absolute;
}

.map-tools-panel__search {
  /* Let Clear move to the next line before it covers the word Search. */
  flex: 1 1 auto;
}

.map-tools-panel__choice {
  display: flex;
  flex-wrap: wrap;
}

.map-tools-panel__choice > button {
  flex: 1 1 auto;
}
</style>

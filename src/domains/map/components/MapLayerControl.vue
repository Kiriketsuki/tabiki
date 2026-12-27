<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, ref } from 'vue'
import { useDismissibleOverlay } from '@/domains/map/composables/use-dismissible-overlay'

const SECTION_SPACING = 'mt-4'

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
    /** Shows only the button while a map card needs the space. */
    readonly saveLabel?: string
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

function updateSearchQuery(event: Event): void {
  const target = event.target as HTMLInputElement | null
  emit('update:searchQuery', target?.value ?? '')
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

function toggleButtonClass(active: boolean): string {
  return active
    ? 'border-[color:var(--color-accent-primary)] bg-[color:var(--color-accent-primary)] text-[color:var(--color-surface)]'
    : 'border-[color:var(--color-edge)] bg-[color:var(--color-surface)] text-[color:var(--color-ink)] hover:bg-[color:var(--color-bg)]'
}

const expanded = ref<boolean>(readSessionExpanded())
const panelRef = ref<HTMLElement | null>(null)

/** The places of an older search must not look like the answer to this one. */
const searchProblem = computed(() => {
  if (props.resultsLoading) return null
  if (props.lastSearchState === 'offline') return 'The search needs a signal.'
  if (props.lastSearchState === 'error') return 'The search did not work.'
  return null
})

const isPanelOpen = computed(() => expanded.value && !props.suspended)

function expandPanel(): void {
  emit('expand')
  expanded.value = true
  writeSessionExpanded(true)
}

function openSave() {
  collapsePanel()
  emit('open-save')
}

function collapsePanel(): void {
  expanded.value = false
  writeSessionExpanded(false)
}

useDismissibleOverlay({
  isOpen: isPanelOpen,
  onClose: collapsePanel,
  rootRef: panelRef,
})
</script>

<template>
  <Transition name="map-control-pill">
    <button
      v-if="!isPanelOpen"
      type="button"
      class="pointer-events-auto flex h-11 w-11 items-center justify-center border shadow-[var(--shadow-sm)] transition-colors hover:bg-[color:var(--color-bg)]"
      style="
        border-radius: var(--radius-pill);
        border-color: var(--color-edge);
        background-color: var(--color-surface);
        color: var(--color-ink);
      "
      aria-label="Find a place"
      aria-expanded="false"
      data-testid="map-layer-control-pill"
      @click="expandPanel"
    >
      <FieldIcon name="layers" width="20" height="20" />
    </button>

    <aside
      v-else
      ref="panelRef"
      class="map-tools-panel pointer-events-auto min-h-0 max-h-full w-[min(92vw,22rem)] shrink overflow-y-auto border p-4 shadow-[var(--shadow-md)]"
      style="
        border-radius: var(--radius-modal);
        border-color: var(--color-border);
        background-color: var(--color-surface);
        color: var(--color-ink);
        font-family: var(--font-body);
      "
      role="region"
      aria-label="Find a place"
      data-testid="map-layer-control"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <p
            class="text-[11px] font-semibold uppercase tracking-[0.26em]"
            style="color: var(--color-accent-primary)"
          >
            Map
          </p>
          <h2
            class="mt-1 text-lg font-semibold"
            style="font-family: var(--font-display); color: var(--color-ink)"
          >
            Find a place
          </h2>
          <p class="mt-1 text-sm leading-5" style="color: var(--color-ink-dim)">
            Search the part of the map that you see.
          </p>
        </div>

        <button
          type="button"
          class="flex h-11 w-11 shrink-0 items-center justify-center border text-[color:var(--color-ink-dim)] transition-colors hover:bg-[color:var(--color-bg)] hover:text-[color:var(--color-ink)]"
          style="
            border-radius: var(--radius-pill);
            border-color: var(--color-edge);
            background-color: var(--color-bg);
          "
          aria-label="Close"
          data-testid="map-layer-control-collapse"
          @click="collapsePanel"
        >
          <FieldIcon name="close" width="14" height="14" />
        </button>
      </div>

      <button
        v-if="saveLabel"
        type="button"
        class="flex min-h-11 items-center gap-2 text-sm font-semibold text-[color:var(--color-accent-primary)]"
        @click="openSave"
      >
        <FieldIcon name="download" />{{ saveLabel }}
      </button>
      <form
        :class="[SECTION_SPACING, 'space-y-3']"
        @submit.prevent="submitSearch"
      >
        <div class="space-y-3">
          <label class="grid gap-1.5">
            <span
              class="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style="color: var(--color-ink-dim)"
            >
              Search
            </span>
            <input
              :value="props.searchQuery"
              :disabled="props.disabled"
              type="search"
              inputmode="search"
              autocomplete="off"
              spellcheck="false"
              placeholder="Name of a place or a street"
              class="border px-3 py-2.5 text-sm outline-none transition"
              style="
                border-radius: var(--radius-paper);
                border-color: var(--color-edge);
                background-color: var(--color-bg);
                color: var(--color-ink);
              "
              data-testid="map-layer-control-search"
              @input="updateSearchQuery"
            />
          </label>

          <label class="grid gap-1.5">
            <span
              class="text-[11px] font-semibold uppercase tracking-[0.2em]"
              style="color: var(--color-ink-dim)"
            >
              Kind of place
            </span>
            <select
              :value="props.selectedCategory"
              :disabled="props.disabled"
              class="border px-3 py-2.5 text-sm outline-none transition"
              style="
                border-radius: var(--radius-paper);
                border-color: var(--color-edge);
                background-color: var(--color-bg);
                color: var(--color-ink);
              "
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
          </label>
        </div>

        <div class="flex gap-2">
          <button
            type="submit"
            :disabled="props.disabled"
            class="flex-1 border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            style="
              border-radius: var(--radius-stamp);
              border-color: var(--color-accent-primary);
              background-color: var(--color-accent-primary);
              color: var(--color-surface);
            "
            data-testid="map-layer-control-search-submit"
          >
            <FieldIcon name="search" /> Search
          </button>

          <button
            type="button"
            :disabled="props.disabled"
            class="border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 hover:bg-[color:var(--color-bg)]"
            style="
              border-radius: var(--radius-stamp);
              border-color: var(--color-edge);
              background-color: var(--color-surface);
              color: var(--color-ink);
            "
            data-testid="map-layer-control-clear"
            @click="clearSearch"
          >
            Clear
          </button>
        </div>
      </form>

      <div
        v-if="searchProblem"
        :class="[SECTION_SPACING, 'flex items-center justify-between gap-3']"
      >
        <p role="alert" class="text-sm" style="color: var(--color-ink)">
          {{ searchProblem }}
        </p>
        <button
          type="button"
          :disabled="props.disabled"
          class="border px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 hover:bg-[color:var(--color-bg)]"
          style="
            border-radius: var(--radius-stamp);
            border-color: var(--color-edge);
            background-color: var(--color-surface);
            color: var(--color-ink);
          "
          @click="submitSearch"
        >
          Try again
        </button>
      </div>

      <div
        v-else-if="
          results.length > 0 ||
          resultsLoading ||
          (hasSearched && lastSearchState === 'empty')
        "
        :class="SECTION_SPACING"
        role="status"
        aria-live="polite"
        aria-atomic="false"
      >
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.2em]"
          style="color: var(--color-ink-dim)"
        >
          Results
        </p>

        <p
          v-if="resultsLoading && results.length === 0"
          class="mt-2 text-sm"
          style="color: var(--color-ink-dim)"
        >
          <FieldIcon name="pending" /> Searching…
        </p>

        <p
          v-else-if="
            !resultsLoading &&
            results.length === 0 &&
            lastSearchState === 'empty'
          "
          class="mt-2 text-sm"
          style="color: var(--color-ink-dim)"
          data-testid="map-layer-control-empty-state"
        >
          <FieldIcon name="empty" /> No places found.
        </p>

        <ul v-else class="mt-2 max-h-48 space-y-1 overflow-y-auto" role="list">
          <li v-for="result in results" :key="result.id" role="listitem">
            <button
              type="button"
              class="w-full border px-3 py-2 text-left text-sm transition-colors hover:bg-[color:var(--color-surface)]"
              style="
                border-radius: var(--radius-card);
                border-color: var(--color-edge);
                background-color: var(--color-bg);
                color: var(--color-ink);
              "
              data-testid="map-layer-control-result-row"
              @click="emit('select-result', result.id)"
            >
              <p class="truncate font-medium">
                <FieldIcon
                  :name="result.category === 'food' ? 'food' : 'pin'"
                />
                {{ result.name }}
              </p>
              <p
                class="mt-0.5 truncate text-xs"
                style="color: var(--color-ink-dim)"
              >
                {{ result.category || 'Place'
                }}<span v-if="result.distance"> · {{ result.distance }}</span>
              </p>
            </button>
          </li>
        </ul>

        <p
          v-if="results.length > 0"
          class="mt-2 text-xs"
          style="color: var(--color-ink-dim)"
        >
          {{ results.length }} {{ results.length === 1 ? 'place' : 'places' }}
        </p>
      </div>

      <div :class="SECTION_SPACING">
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.2em]"
          style="color: var(--color-ink-dim)"
        >
          Show on the map
        </p>

        <div class="mt-2 grid grid-cols-3 gap-2">
          <button
            type="button"
            :disabled="props.disabled"
            :class="toggleButtonClass(props.poiEnabled)"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :aria-pressed="props.poiEnabled"
            data-testid="map-layer-control-poi-toggle"
            @click="emitToggle('poi', props.poiEnabled)"
          >
            Places
          </button>

          <button
            type="button"
            :disabled="props.disabled"
            :class="toggleButtonClass(props.heatmapEnabled)"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :aria-pressed="props.heatmapEnabled"
            data-testid="map-layer-control-heatmap-toggle"
            @click="emitToggle('heatmap', props.heatmapEnabled)"
          >
            Busy areas
          </button>

          <button
            type="button"
            :disabled="props.disabled"
            :class="toggleButtonClass(props.streetLevelEnabled)"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :aria-pressed="props.streetLevelEnabled"
            data-testid="map-layer-control-street-toggle"
            @click="emitToggle('streetLevel', props.streetLevelEnabled)"
          >
            Street photos
          </button>
        </div>
      </div>

      <div :class="SECTION_SPACING">
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.2em]"
          style="color: var(--color-ink-dim)"
        >
          Zoom
        </p>

        <div class="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            :disabled="props.disabled"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 hover:bg-[color:var(--color-bg)]"
            style="
              border-color: var(--color-edge);
              background-color: var(--color-surface);
              color: var(--color-ink);
            "
            aria-label="Zoom in"
            data-testid="map-layer-control-zoom-in"
            @click="emit('zoom-in')"
          >
            <FieldIcon name="add" />
          </button>
          <button
            type="button"
            :disabled="props.disabled"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 hover:bg-[color:var(--color-bg)]"
            style="
              border-color: var(--color-edge);
              background-color: var(--color-surface);
              color: var(--color-ink);
            "
            aria-label="Zoom out"
            data-testid="map-layer-control-zoom-out"
            @click="emit('zoom-out')"
          >
            <FieldIcon name="minus" />
          </button>
        </div>
      </div>

      <div v-if="props.heatmapEnabled" :class="SECTION_SPACING">
        <p
          class="text-[11px] font-semibold uppercase tracking-[0.2em]"
          style="color: var(--color-ink-dim)"
        >
          Busy areas
        </p>

        <div class="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            :disabled="props.disabled"
            :class="toggleButtonClass(props.heatmapMode === 'discovery')"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :aria-pressed="props.heatmapMode === 'discovery'"
            data-testid="map-layer-control-heatmap-discovery"
            @click="setHeatmapMode('discovery')"
          >
            Places to find
          </button>

          <button
            type="button"
            :disabled="props.disabled"
            :class="toggleButtonClass(props.heatmapMode === 'coverage')"
            class="rounded-[var(--radius-stamp)] border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
            :aria-pressed="props.heatmapMode === 'coverage'"
            data-testid="map-layer-control-heatmap-coverage"
            @click="setHeatmapMode('coverage')"
          >
            Your stops
          </button>
        </div>
      </div>
    </aside>
  </Transition>
</template>

<style scoped>
.map-control-pill-enter-active,
.map-control-pill-leave-active {
  transition:
    transform var(--motion-panel) var(--ease-standard),
    opacity var(--motion-feedback) var(--ease-standard);
  transform-origin: top right;
}

.map-control-pill-leave-active {
  position: absolute;
  top: 56px;
  right: 0;
  /* The map rail sets pointer-events: auto on its children with a stronger selector. */
  pointer-events: none !important;
}

.map-control-pill-enter-from,
.map-control-pill-leave-to {
  opacity: 0;
  transform: scale(0.92);
}

@media (prefers-reduced-motion: reduce) {
  .map-control-pill-enter-active,
  .map-control-pill-leave-active {
    transition: none;
  }
}
</style>

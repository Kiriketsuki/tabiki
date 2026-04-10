<script setup lang="ts">
import { computed } from 'vue'

type MapLayerCategory = {
  readonly value: string
  readonly label: string
}

type HeatmapMode = 'discovery' | 'coverage'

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
  }>(),
  {
    categories: () => [
      { value: 'all', label: 'All categories' },
      { value: 'food', label: 'Food and drink' },
      { value: 'sights', label: 'Attractions' },
      { value: 'shopping', label: 'Shopping' },
      { value: 'transit', label: 'Transit' },
      { value: 'stay', label: 'Stays' },
    ],
    disabled: false,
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
    ? 'border-sky-200/65 bg-sky-400/16 text-sky-50 shadow-[inset_0_0_0_1px_rgba(186,230,253,0.14)]'
    : 'border-white/10 bg-white/5 text-slate-200 hover:border-white/20 hover:bg-white/10'
}
</script>

<template>
  <aside
    class="pointer-events-auto absolute right-4 top-4 z-20 w-[min(92vw,22rem)] rounded-[1.6rem] border border-white/10 bg-slate-950/88 p-4 text-white shadow-2xl backdrop-blur"
    role="region"
    aria-label="Map layers and POI search"
    data-testid="map-layer-control"
  >
    <div class="flex items-start justify-between gap-3">
      <div>
        <p class="text-[11px] font-semibold uppercase tracking-[0.26em] text-sky-200/80">
          Map tools
        </p>
        <h2 class="mt-2 text-lg font-semibold text-white">
          Layers and POI search
        </h2>
        <p class="mt-1 text-sm leading-5 text-slate-300">
          Search places first, then tune overlays.
        </p>
      </div>

      <div
        class="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-200"
      >
        POI first
      </div>
    </div>

    <form class="mt-4 space-y-4" @submit.prevent="submitSearch">
      <div class="space-y-3">
        <label class="grid gap-1.5">
          <span class="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            POI search
          </span>
          <input
            :value="props.searchQuery"
            :disabled="props.disabled"
            type="search"
            inputmode="search"
            autocomplete="off"
            spellcheck="false"
            placeholder="Search POIs, names, or streets"
            class="rounded-2xl border border-white/8 bg-white/5 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-300/60 focus:bg-white/8"
            data-testid="map-layer-control-search"
            @input="updateSearchQuery"
          />
        </label>

        <label class="grid gap-1.5">
          <span class="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
            Category
          </span>
          <select
            :value="props.selectedCategory"
            :disabled="props.disabled"
            class="rounded-2xl border border-white/8 bg-white/5 px-3 py-2.5 text-sm text-white outline-none transition focus:border-sky-300/60 focus:bg-white/8"
            data-testid="map-layer-control-category"
            @change="updateCategory"
          >
            <option
              v-for="category in categories"
              :key="category.value"
              :value="category.value"
              class="bg-slate-950 text-white"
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
          class="flex-1 rounded-full border border-sky-200/30 bg-sky-400 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-transform duration-150 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60"
          data-testid="map-layer-control-search-submit"
        >
          Search
        </button>

        <button
          type="button"
          :disabled="props.disabled"
          class="rounded-full border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
          data-testid="map-layer-control-clear"
          @click="clearSearch"
        >
          Clear
        </button>
      </div>
    </form>

    <div class="mt-4">
      <p class="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
        Layer visibility
      </p>

      <div class="mt-2 grid grid-cols-3 gap-2">
        <button
          type="button"
          :disabled="props.disabled"
          :class="toggleButtonClass(props.poiEnabled)"
          class="rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :aria-pressed="props.poiEnabled"
          data-testid="map-layer-control-poi-toggle"
          @click="emitToggle('poi', props.poiEnabled)"
        >
          POI
        </button>

        <button
          type="button"
          :disabled="props.disabled"
          :class="toggleButtonClass(props.heatmapEnabled)"
          class="rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :aria-pressed="props.heatmapEnabled"
          data-testid="map-layer-control-heatmap-toggle"
          @click="emitToggle('heatmap', props.heatmapEnabled)"
        >
          Heatmap
        </button>

        <button
          type="button"
          :disabled="props.disabled"
          :class="toggleButtonClass(props.streetLevelEnabled)"
          class="rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :aria-pressed="props.streetLevelEnabled"
          data-testid="map-layer-control-street-toggle"
          @click="emitToggle('streetLevel', props.streetLevelEnabled)"
        >
          Street
        </button>
      </div>
    </div>

    <div v-if="props.heatmapEnabled" class="mt-4">
      <p class="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
        Heatmap mode
      </p>

      <div class="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          :disabled="props.disabled"
          :class="toggleButtonClass(props.heatmapMode === 'discovery')"
          class="rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :aria-pressed="props.heatmapMode === 'discovery'"
          data-testid="map-layer-control-heatmap-discovery"
          @click="setHeatmapMode('discovery')"
        >
          Discovery
        </button>

        <button
          type="button"
          :disabled="props.disabled"
          :class="toggleButtonClass(props.heatmapMode === 'coverage')"
          class="rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          :aria-pressed="props.heatmapMode === 'coverage'"
          data-testid="map-layer-control-heatmap-coverage"
          @click="setHeatmapMode('coverage')"
        >
          Coverage
        </button>
      </div>
    </div>
  </aside>
</template>

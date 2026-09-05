<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { PersistedTrip } from '@/domains/trip/models/persisted'
import { usePreferencesStore } from '@/shared/stores/preferences-store'

interface TravelYearWaveformProps {
  trips: readonly PersistedTrip[]
  /** Zoom modes — all-time or single year. */
  zoom?: 'all-time' | 'year'
}

const props = withDefaults(defineProps<TravelYearWaveformProps>(), {
  zoom: 'year',
})

const emit = defineEmits<{
  'window-change': [{ startYear: number; endYear: number }]
}>()

const preferences = usePreferencesStore()

const currentZoom = ref<'all-time' | 'year'>(props.zoom)

watch(
  () => props.zoom,
  (next) => (currentZoom.value = next),
)

const minimized = computed(() => preferences.waveformVisibility === 'minimized')

function minimize(): void {
  preferences.setWaveformVisibility('minimized')
}

function expand(): void {
  preferences.setWaveformVisibility('expanded')
}

interface TripMark {
  readonly id: string
  readonly name: string
  readonly startYear: number
  readonly startMonth: number
  readonly endYear: number
  readonly endMonth: number
}

const marks = computed<readonly TripMark[]>(() =>
  props.trips
    .filter((t) => typeof t.start_date === 'string')
    .map((t) => {
      const start = new Date(t.start_date)
      const end = new Date(t.end_date || t.start_date)
      return {
        id: t.id,
        name: t.name,
        startYear: start.getFullYear(),
        startMonth: start.getMonth(),
        endYear: end.getFullYear(),
        endMonth: end.getMonth(),
      }
    }),
)

const yearBounds = computed(() => {
  if (marks.value.length === 0) {
    const y = new Date().getFullYear()
    return { min: y - 1, max: y + 1 }
  }
  const years = marks.value.flatMap((m) => [m.startYear, m.endYear])
  return {
    min: Math.min(...years) - 1,
    max: Math.max(...years) + 1,
  }
})

const thisYear = new Date().getFullYear()

const yearWindow = ref<{ startYear: number; endYear: number }>({
  startYear: preferences.waveformWindow.startYear ?? thisYear,
  endYear: preferences.waveformWindow.endYear ?? thisYear,
})

function applyZoom(zoom: 'all-time' | 'year'): void {
  currentZoom.value = zoom
  if (zoom === 'all-time') {
    yearWindow.value = {
      startYear: yearBounds.value.min,
      endYear: yearBounds.value.max,
    }
  } else {
    yearWindow.value = { startYear: thisYear, endYear: thisYear }
  }
  preferences.setWaveformWindow({
    mode: zoom === 'year' ? 'current' : 'all',
    startYear: yearWindow.value.startYear,
    endYear: yearWindow.value.endYear,
  })
  emit('window-change', { ...yearWindow.value })
}

/* Map a (year, month) into SVG x ∈ [0, 1000] over the current window. */
function xFor(year: number, month: number): number {
  const span = (yearWindow.value.endYear - yearWindow.value.startYear) * 12 + 12
  const offset = (year - yearWindow.value.startYear) * 12 + month
  return (offset / span) * 1000
}

/* Build a wave whose amplitude tracks per-month trip density within the window. */
const wavePath = computed(() => {
  const span = (yearWindow.value.endYear - yearWindow.value.startYear) * 12 + 12
  if (span <= 0) return ''

  const counts = new Array<number>(span).fill(0)
  for (const m of marks.value) {
    const s = (m.startYear - yearWindow.value.startYear) * 12 + m.startMonth
    const e = (m.endYear - yearWindow.value.startYear) * 12 + m.endMonth
    const lo = Math.max(0, Math.min(span - 1, s))
    const hi = Math.max(0, Math.min(span - 1, e))
    for (let k = lo; k <= hi; k += 1) counts[k] += 1
  }

  /* Light neighbor smoothing so single-month trips still draw a hump. */
  const smoothed = counts.map((_, i) => {
    const a = counts[i - 1] ?? 0
    const b = counts[i]
    const c = counts[i + 1] ?? 0
    return (a + b * 2 + c) / 4
  })

  const peak = Math.max(0, ...smoothed)
  if (peak === 0) return ''

  const baseline = 60
  const topPeak = 8
  const pts: string[] = []
  const steps = Math.max(40, span * 4)
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * span
    const idx = Math.min(span - 1, Math.floor(t))
    const next = Math.min(span - 1, idx + 1)
    const frac = t - idx
    const v = smoothed[idx] * (1 - frac) + smoothed[next] * frac
    const y = baseline - (v / peak) * (baseline - topPeak)
    const x = (i / steps) * 1000
    pts.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
  }
  pts.push(`L1000,${baseline} L0,${baseline} Z`)
  return pts.join(' ')
})

const yearLabels = computed(() => {
  const labels: { x: number; year: number }[] = []
  for (
    let y = yearWindow.value.startYear;
    y <= yearWindow.value.endYear;
    y += 1
  ) {
    labels.push({ x: xFor(y, 6), year: y })
  }
  return labels
})
</script>

<template>
  <section
    class="waveform"
    :class="{ 'waveform--minimized': minimized }"
    role="group"
    aria-label="Travel year waveform"
  >
    <div class="waveform__controls">
      <button
        v-for="mode in ['all-time', 'year'] as const"
        :key="mode"
        type="button"
        class="waveform__zoom"
        :class="{ 'waveform__zoom--active': currentZoom === mode }"
        :aria-pressed="currentZoom === mode"
        :disabled="minimized"
        @click="applyZoom(mode)"
      >
        {{ mode === 'all-time' ? 'All-time' : 'Year' }}
      </button>

      <div class="waveform__spacer" />

      <button
        type="button"
        class="waveform__icon-btn"
        :aria-label="minimized ? 'Expand waveform' : 'Minimize waveform'"
        @click="minimized ? expand() : minimize()"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.75"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path v-if="minimized" d="m18 15-6-6-6 6" />
          <path v-else d="m6 9 6 6 6-6" />
        </svg>
      </button>
    </div>

    <div class="waveform__collapse">
      <div class="waveform__collapse-inner">
        <svg
          class="waveform__svg"
          viewBox="0 0 1000 60"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id="waveform-fill" x1="0" x2="0" y1="0" y2="1">
              <stop
                offset="0%"
                stop-color="var(--color-accent-primary)"
                stop-opacity="0.6"
              />
              <stop
                offset="100%"
                stop-color="var(--color-accent-primary)"
                stop-opacity="0.12"
              />
            </linearGradient>
          </defs>

          <path
            :d="wavePath"
            fill="url(#waveform-fill)"
            stroke="var(--color-accent-primary)"
            stroke-width="1"
            stroke-opacity="0.55"
          />

          <!-- Year ticks -->
          <g stroke="var(--color-rule)" stroke-width="0.5">
            <line
              v-for="l in yearLabels"
              :key="`tick-${l.year}`"
              :x1="l.x"
              :x2="l.x"
              y1="0"
              y2="60"
              stroke-dasharray="2 3"
            />
          </g>

          <!-- Trip markers -->
          <g>
            <line
              v-for="m in marks"
              :key="m.id"
              :x1="xFor(m.startYear, m.startMonth)"
              :x2="xFor(m.endYear, m.endMonth + 1)"
              :y1="36"
              :y2="36"
              stroke="var(--color-accent-primary)"
              stroke-width="3"
              stroke-linecap="round"
            />
          </g>
        </svg>

        <div class="waveform__labels" aria-hidden="true">
          <span
            v-for="l in yearLabels"
            :key="`label-${l.year}`"
            class="waveform__label"
            :style="{ left: `${(l.x / 1000) * 100}%` }"
            >{{ l.year }}</span
          >
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.waveform {
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--color-card);
  border-top: 1px solid var(--color-border);
  padding: var(--space-2) var(--space-3) var(--space-3);
  font-family: var(--font-body);
}

.waveform__controls {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 4px;
}

.waveform__spacer {
  flex: 1;
}

.waveform__icon-btn {
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--color-card) 92%, white 8%);
  border: 1px solid color-mix(in srgb, var(--color-border) 82%, white 18%);
  box-shadow:
    0 10px 28px rgba(15, 23, 42, 0.22),
    0 4px 10px rgba(15, 23, 42, 0.14);
  color: var(--color-ink);
  cursor: pointer;
  border-radius: 999px;
  transition:
    transform 160ms ease,
    box-shadow 160ms ease,
    background-color 160ms ease,
    border-color 160ms ease;
}

.waveform__icon-btn:hover {
  transform: translateY(-1px);
  background: color-mix(in srgb, var(--color-card) 84%, white 16%);
  border-color: color-mix(
    in srgb,
    var(--color-accent-primary) 24%,
    var(--color-border) 76%
  );
  box-shadow:
    0 14px 32px rgba(15, 23, 42, 0.24),
    0 6px 12px rgba(15, 23, 42, 0.16);
}

.waveform__icon-btn:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.waveform__icon-btn svg {
  width: 16px;
  height: 16px;
}

.waveform--minimized {
  padding-bottom: var(--space-2);
}

.waveform--minimized .waveform__controls {
  margin-bottom: 0;
}

.waveform__collapse {
  display: grid;
  grid-template-rows: 1fr;
  transition: grid-template-rows 220ms ease;
}

.waveform--minimized .waveform__collapse {
  grid-template-rows: 0fr;
}

.waveform__collapse-inner {
  overflow: hidden;
  min-height: 0;
}

.waveform__zoom {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  padding: 2px 8px;
  background: transparent;
  border: 1px solid var(--color-rule);
  border-radius: 2px;
  color: var(--color-ink-dim);
  cursor: pointer;
  min-height: 44px;
  min-width: 44px;
}

.waveform__zoom:focus-visible {
  outline: 2px solid var(--color-accent-primary);
  outline-offset: 2px;
}

.waveform__zoom--active {
  color: var(--color-accent-primary);
  border-color: var(--color-accent-primary);
}

.waveform__svg {
  width: 100%;
  height: 60px;
  display: block;
}

.waveform__labels {
  position: relative;
  height: 14px;
  margin-top: 2px;
}

.waveform__labels::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  top: 50%;
  border-top: 1px dashed var(--color-rule);
  pointer-events: none;
}

.waveform__label {
  position: absolute;
  transform: translateX(-50%);
  font-family: var(--font-mono);
  font-size: 10px;
  color: var(--color-ink-dim);
  background: var(--color-card);
  padding: 0 6px;
  line-height: 14px;
  z-index: 1;
}
</style>

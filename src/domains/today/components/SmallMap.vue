<script setup lang="ts">
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import type { SavedMap } from '@/domains/map/services/saved-map'
import { logger } from '@/shared/logger'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import { planSmallMap, SMALL_MAP_HEIGHT } from '../small-map-view'
import type { Pixel } from '../small-map-view'
import { pointOf } from '@/shared/point'
import type { StopCard } from '../today-screen'

const props = defineProps<{
  next: StopCard
  current?: StopCard
  slug: string
  /** The map on this phone. The page reads it again after each save. */
  savedMap: SavedMap | null
}>()

const MAX_WIDTH = 544
const theme = useThemeStore()
const width = ref(Math.min(window.innerWidth, MAX_WIDTH))
const online = ref(navigator.onLine)

const plan = computed(() =>
  planSmallMap(
    props.next.location,
    props.current?.location,
    width.value,
    props.savedMap,
    online.value,
  ),
)
/** A new text means a new picture. The place, the width or the source changed. */
const picture = computed(() => {
  const { view, source } = plan.value ?? {}
  return view && JSON.stringify([view, source?.kind, theme.resolvedTheme])
})

/** Says why there are no streets, and what helps. */
const paperNote = computed(() => {
  if (plan.value?.source.kind !== 'paper') return ''
  return props.savedMap
    ? 'No signal. This stop is outside your saved map.'
    : 'No signal. Save the map on the Plan page next time.'
})

const canvas = useTemplateRef<HTMLElement>('canvas')
const box = useTemplateRef<HTMLElement>('box')
const state = ref<'waiting' | 'drawn' | 'failed'>('waiting')
let drawing: AbortController | undefined

/** The text of the screen comes first, so the map code waits for a free moment. */
function freeMoment(): Promise<void> {
  return new Promise((resolve) => {
    if ('requestIdleCallback' in window) {
      requestIdleCallback(() => resolve(), { timeout: 1000 })
    } else setTimeout(resolve, 200)
  })
}

async function draw(): Promise<void> {
  drawing?.abort()
  state.value = 'waiting'
  const current = (drawing = new AbortController())
  await freeMoment()
  const next = pointOf(props.next.location)
  if (current.signal.aborted || !canvas.value || !plan.value || !next) return
  const { view, source } = plan.value
  if (source.kind === 'paper') return
  try {
    const { drawSmallMap } = await import('../small-map-canvas')
    if (current.signal.aborted) return
    await drawSmallMap(
      canvas.value,
      { view, source },
      next,
      current.signal,
      () => void draw(),
    )
    if (!current.signal.aborted) state.value = 'drawn'
  } catch (error) {
    if (current.signal.aborted) return
    logger.error('[today] the small map did not load', error)
    current.abort()
    state.value = 'failed'
  }
}

/** A signal that comes back can finish the picture. The box keeps its place. */
function onSignal(): void {
  online.value = true
  if (state.value === 'failed') void draw()
}
function onReturn(): void {
  if (document.visibilityState === 'visible') online.value = navigator.onLine
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width > 0) width.value = entry.contentRect.width
  })
  window.addEventListener('online', onSignal)
  document.addEventListener('visibilitychange', onReturn)
})
watch(
  box,
  (element, old) => {
    if (old) observer?.unobserve(old)
    if (element) observer?.observe(element)
  },
  { flush: 'post' },
)
watch(picture, () => void draw(), { immediate: true, flush: 'post' })
onUnmounted(() => {
  drawing?.abort()
  observer?.disconnect()
  window.removeEventListener('online', onSignal)
  document.removeEventListener('visibilitychange', onReturn)
})

const at = ({ x, y }: Pixel): string => `translate(${x} ${y})`
/** The two labels stand on the outer sides, so that they never meet. */
const nowSide = computed(() => {
  const { now, next } = plan.value?.view ?? {}
  return now && next && now.x < next.x ? -1 : 1
})
const anchor = (side: number): 'start' | 'end' => (side < 0 ? 'end' : 'start')
</script>

<template>
  <RouterLink
    v-if="plan"
    class="today-map"
    :to="{ name: 'trip-detail', params: { slug }, query: { stop: next.id } }"
    :aria-label="
      [`Show ${next.name} on the map of the trip`, paperNote]
        .filter(Boolean)
        .join('. ')
    "
    draggable="false"
  >
    <span
      ref="box"
      class="today-map__box"
      :class="{ 'today-map__box--paper': paperNote }"
      aria-hidden="true"
    >
      <span
        ref="canvas"
        class="today-map__canvas"
        :class="{ 'today-map__canvas--drawn': state === 'drawn' }"
      />
      <svg
        class="today-map__pins"
        :viewBox="`${-width / 2} ${-SMALL_MAP_HEIGHT / 2} ${width} ${SMALL_MAP_HEIGHT}`"
      >
        <template v-if="plan.view.now">
          <path
            class="today-map__line"
            :d="`M${plan.view.now.x} ${plan.view.now.y}L${plan.view.next.x} ${plan.view.next.y}`"
          />
          <g :transform="at(plan.view.now)">
            <circle class="today-map__dot" r="9" />
            <text :x="20 * nowSide" y="6" :text-anchor="anchor(nowSide)">
              Now
            </text>
          </g>
        </template>
        <g :transform="at(plan.view.next)">
          <path
            class="today-map__pin"
            d="M0 0C-4 -8 -13 -14 -13 -24A13 13 0 1 1 13 -24C13 -14 4 -8 0 0Z"
          />
          <circle class="today-map__hole" cy="-24" r="4.5" />
          <text
            v-if="plan.view.now"
            :x="-20 * nowSide"
            y="-18"
            :text-anchor="anchor(-nowSide)"
          >
            Next
          </text>
        </g>
      </svg>
      <span v-if="plan.view.distance" class="today-map__distance">
        {{ plan.view.distance }}
      </span>
      <span v-if="paperNote" class="today-map__note">{{ paperNote }}</span>
      <span v-else-if="state === 'failed'" class="today-map__credit">
        The map did not load.
      </span>
      <span v-else class="today-map__credit">
        OpenFreeMap © OpenMapTiles © OpenStreetMap
      </span>
    </span>
  </RouterLink>
</template>

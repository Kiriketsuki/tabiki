<script setup lang="ts">
import NoMapNote from '@/domains/map/components/NoMapNote.vue'
import { cannotDrawMaps, checkDrawing } from '@/domains/map/utils/can-draw'
import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  useTemplateRef,
  watch,
} from 'vue'
import type { SavedMap } from '@/domains/map/services/saved-map'
import { watchMemory } from '@/domains/map/utils/drawing-memory'
import { logger } from '@/shared/logger'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import ring from '@/assets/pen/ring.svg?raw'
import MapCredits from '@/domains/map/components/MapCredits.vue'
import { mapScale } from '@/domains/map/utils/map-scale'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperMap, PaperScale } from '@/shared/ui/paper'
import { planSmallMap } from '../small-map-view'
import type { BoxSize, Pixel } from '../small-map-view'
import { pointOf } from '@/shared/point'
import type { StopCard } from '../today-screen'

const props = defineProps<{
  next: StopCard
  current?: StopCard
  slug: string
  /** Undefined while Today checks the tiles. */
  savedMap?: SavedMap | null
  /** The page shows a way on foot, so its source needs a credit. */
  hasWalk?: boolean
}>()

// The frame has one of two heights, as the shared part sets them. The first
// guess is right for a phone, so the picture draws once.
const SIDES_PX = 32
const FRAME_PX = 8
const WIDE_PX = 416
function firstSize(): BoxSize {
  const width = Math.min(window.innerWidth, 960) - SIDES_PX
  return {
    width: width - FRAME_PX,
    height: (width < WIDE_PX ? 176 : 240) - FRAME_PX,
  }
}
const theme = useThemeStore()
const size = ref(firstSize())
const online = ref(navigator.onLine)

const plan = computed(() =>
  planSmallMap(
    props.next.location,
    props.current?.location,
    size.value,
    props.savedMap ?? null,
    props.savedMap !== undefined && online.value,
  ),
)
/** A new text means a new picture. The place, the width or the source changed. */
const picture = computed(() => {
  const { view, source } = plan.value ?? {}
  return view && JSON.stringify([view, source?.kind, theme.resolvedTheme])
})

/** Says why there are no streets, and what helps. */
const paperNote = computed(() => {
  if (props.savedMap === undefined || plan.value?.source.kind !== 'paper')
    return ''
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

const keepMemory = watchMemory(
  () => void draw(),
  () => {
    drawing?.abort()
    state.value = 'failed'
  },
)

async function draw(): Promise<void> {
  drawing?.abort()
  state.value = 'waiting'
  const current = (drawing = new AbortController())
  await freeMoment()
  if (current.signal.aborted || !checkDrawing()) return
  const next = pointOf(props.next.location)
  if (!canvas.value || !plan.value || !next) return
  const { view, source } = plan.value
  if (source.kind === 'paper') return
  try {
    const { drawSmallMap } = await import('../small-map-canvas')
    if (current.signal.aborted) return
    await drawSmallMap(
      canvas.value,
      { view, source },
      next,
      theme.resolvedTheme === 'dark',
      current.signal,
      keepMemory,
    )
    if (!current.signal.aborted) state.value = 'drawn'
  } catch (error) {
    if (current.signal.aborted) return
    logger.error('[today] the small map did not load', error)
    current.abort()
    state.value = 'failed'
  }
}

/** The signal can change while Today checks the tiles. */
function onSignal(): void {
  online.value = navigator.onLine
  if (online.value && state.value === 'failed') void draw()
}
function onReturn(): void {
  if (document.visibilityState === 'visible') online.value = navigator.onLine
}

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (width > 0 && height > 0) size.value = { width, height }
  })
  window.addEventListener('online', onSignal)
  window.addEventListener('offline', onSignal)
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
  window.removeEventListener('offline', onSignal)
  document.removeEventListener('visibilitychange', onReturn)
})

const scale = computed(() => {
  if (!plan.value) return null
  const { center, zoom } = plan.value.view
  return mapScale(zoom, center.lat)
})
const loop = ring.match(/<path d="([^"]+)"/)?.[1]

const at = ({ x, y }: Pixel): string => `translate(${x} ${y})`
/** The two labels stand on the outer sides, so that they never meet. */
const nowSide = computed(() => {
  const { now, next } = plan.value?.view ?? {}
  return now && next && now.x < next.x ? -1 : 1
})
const anchor = (side: number): 'start' | 'end' => (side < 0 ? 'end' : 'start')
</script>

<template>
  <template v-if="cannotDrawMaps">
    <NoMapNote v-if="plan" />
    <small v-if="hasWalk" class="today-map__walks">
      Ways on foot: Valhalla, FOSSGIS, © OpenStreetMap contributors.
    </small>
  </template>
  <PaperMap v-else-if="plan" class="today-map">
    <span ref="box" class="today-map__box">
      <span
        ref="canvas"
        class="today-map__canvas"
        aria-hidden="true"
        :class="{ 'today-map__canvas--drawn': state === 'drawn' }"
      />
      <svg
        class="today-map__pins"
        aria-hidden="true"
        :viewBox="`${-size.width / 2} ${-size.height / 2} ${size.width} ${size.height}`"
      >
        <template v-if="plan.view.now">
          <path
            class="today-map__line"
            :d="`M${plan.view.now.x} ${plan.view.now.y}L${plan.view.next.x} ${plan.view.next.y}`"
          />
          <g :transform="at(plan.view.now)">
            <circle class="today-map__dot" r="8" />
            <text :x="20 * nowSide" y="6" :text-anchor="anchor(nowSide)">
              Now
            </text>
          </g>
        </template>
        <g :transform="at(plan.view.next)">
          <circle class="today-map__pin" r="12" />
          <FieldIcon
            :name="next.kind"
            x="-8"
            y="-8"
            width="16"
            height="16"
            class="today-map__kind"
          />
          <path
            class="today-map__ring"
            transform="translate(-20 -20)"
            :d="loop"
          />
          <text
            v-if="plan.view.now"
            :x="-26 * nowSide"
            y="6"
            :text-anchor="anchor(-nowSide)"
          >
            Next
          </text>
        </g>
      </svg>
      <RouterLink
        class="today-map__link"
        :to="{
          name: 'trip-detail',
          params: { slug },
          query: { stop: next.id },
        }"
        :aria-label="
          [
            `Show ${next.name} on the map of the trip`,
            paperNote,
            plan.view.now && current && `Now at ${current.name}`,
          ]
            .filter(Boolean)
            .join('. ')
        "
        draggable="false"
      />
    </span>
    <template #margin>
      <span v-if="paperNote">{{ paperNote }}</span>
      <span v-else-if="state === 'failed'">The map did not load.</span>
      <template v-else>
        <PaperScale :scale="scale" />
        <MapCredits />
        <span v-if="plan.view.distance" class="today-map__distance">
          {{ plan.view.distance }}
        </span>
      </template>
      <span v-if="hasWalk" class="today-map__walks">
        Ways on foot: Valhalla, FOSSGIS.
        <a
          href="https://www.openstreetmap.org/fixthemap"
          target="_blank"
          rel="noopener"
          >Fix the map</a
        >
      </span>
      <slot />
    </template>
  </PaperMap>
  <!-- Without a place on the map, the offer to save the map still counts. -->
  <slot v-else />
</template>

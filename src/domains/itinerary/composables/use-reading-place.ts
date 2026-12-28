import {
  onBeforeUnmount,
  onMounted,
  watch,
  type Ref,
  type WatchSource,
} from 'vue'
import { nearStops } from '../utils/near-stops'

/** What a person reads in the list, so that the map can show the same. */
export interface ReadingPlace {
  /** The day, while two or more days are open and none of them has the map. */
  readonly dayId: string | null
  /** The stops in sight and the ones around them. Empty without such a day. */
  readonly stopIds: readonly string[]
}

export const NOTHING_READ: ReadingPlace = { dayId: null, stopIds: [] }
/** The eye of a reader is above the middle of the page. */
const READING_LINE = 1 / 3
/** A fast scroll passes many stops, and the map must not draw each of them. */
const PAUSE_MS = 100

export function isSamePlace(a: ReadingPlace, b: ReadingPlace): boolean {
  return a.dayId === b.dayId && a.stopIds.join() === b.stopIds.join()
}

function dayAtLine(root: HTMLElement, line: number): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>('.day-list__entry')].find(
    (day) => {
      const { top, bottom } = day.getBoundingClientRect()
      return top <= line && line < bottom
    },
  )
}

function stopsInSight(day: HTMLElement, page: DOMRect): readonly string[] {
  const stops = [...day.querySelectorAll<HTMLElement>('[data-item-id]')]
  if (stops.length === 0) return []
  const boxes = stops.map((stop) => stop.getBoundingClientRect())
  const below = boxes.findIndex(({ bottom }) => bottom > page.top)
  const first = below < 0 ? stops.length - 1 : below
  const last = boxes.findLastIndex(({ top }) => top < page.bottom)
  return nearStops(
    stops.map(({ dataset }) => dataset.itemId ?? ''),
    first,
    Math.max(first, last),
  )
}

/** Tells after each change what a person reads. The answer is often the same. */
export function useReadingPlace(
  root: Readonly<Ref<HTMLElement | null>>,
  mapDayId: () => string | null,
  isExpanded: (dayId: string) => boolean,
  changes: WatchSource[],
  onRead: (place: ReadingPlace) => void,
): void {
  let page: HTMLElement | null = null
  let observer: ResizeObserver | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let frame = 0

  function find(list: HTMLElement, sight: DOMRect): ReadingPlace {
    const open = [
      ...list.querySelectorAll<HTMLElement>('.day-list__entry'),
    ].filter(({ dataset }) => isExpanded(dataset.dayId ?? ''))
    const own = open.find(({ dataset }) => dataset.dayId === mapDayId())
    if (own) return { dayId: null, stopIds: stopsInSight(own, sight) }
    if (open.length < 2) return NOTHING_READ
    const day = dayAtLine(list, sight.top + sight.height * READING_LINE)
    if (!day || !open.includes(day)) return NOTHING_READ
    return {
      dayId: day.dataset.dayId ?? null,
      stopIds: stopsInSight(day, sight),
    }
  }

  function measure(): void {
    timer = undefined
    if (!root.value || !page) return
    onRead(find(root.value, page.getBoundingClientRect()))
  }
  const measureSoon = (): void => {
    timer ??= setTimeout(measure, PAUSE_MS)
  }
  // After a change the page still scrolls to its day. Its place counts, and the
  // frame has to measure the page anyway.
  const measureInFrame = (): void => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }

  onMounted(() => {
    page = root.value?.closest<HTMLElement>('[role="tabpanel"]') ?? null
    page?.addEventListener('scroll', measureSoon, { passive: true })
    if (page && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measureSoon)
      observer.observe(page)
    }
    measureInFrame()
  })
  watch(changes, measureInFrame, { flush: 'post' })
  onBeforeUnmount(() => {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    observer?.disconnect()
    page?.removeEventListener('scroll', measureSoon)
  })
}

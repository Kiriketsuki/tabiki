import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'

/** A heading that takes more of the screen than this hides the list below it. */
const LARGEST_SHARE = 0.25

export interface StuckHeading {
  /** The height of the line with the day and the button that closes it. */
  readonly linePx: number
  /** On a very short list even the date can cover most of the next stop. */
  readonly scrollDate: boolean
  /** The title takes too much room, so it scrolls away with the list. */
  readonly isLong: boolean
  /** The part that stays at the top while the list scrolls. */
  readonly stuckPx: number
}

/** Keep the date and the title in sight while there is room for the stops. */
export function useStuckHeading(
  line: Readonly<Ref<HTMLElement | null>>,
  title: Readonly<Ref<HTMLElement | null>>,
): Readonly<Ref<StuckHeading>> {
  const heading = shallowRef<StuckHeading>({
    linePx: 0,
    scrollDate: false,
    isLong: false,
    stuckPx: 0,
  })
  let observer: ResizeObserver | undefined

  watch(
    [line, title],
    ([top, name]) => {
      observer?.disconnect()
      if (!top || !name) return
      const page = top.closest('[role="tabpanel"]')
      const measure = () => {
        const linePx = top.offsetHeight
        const namePx = name.offsetHeight
        const allPx = linePx + namePx
        const listPx = page?.clientHeight ?? 0
        // Move the date for a name that then fits. A longer name needs
        // scrolling either way, so keep the date above its stops.
        const scrollDate =
          listPx > 0 &&
          (linePx > listPx / 2 || (namePx <= listPx && allPx > listPx))
        const isLong = scrollDate || allPx > window.innerHeight * LARGEST_SHARE
        const stuckPx = scrollDate ? 0 : isLong ? linePx : allPx
        heading.value = { linePx, scrollDate, isLong, stuckPx }
      }
      measure()
      if (typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(measure)
      observer.observe(top)
      observer.observe(name)
      if (page) observer.observe(page)
      // A turned phone has another height.
      observer.observe(document.documentElement)
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => observer?.disconnect())
  return heading
}

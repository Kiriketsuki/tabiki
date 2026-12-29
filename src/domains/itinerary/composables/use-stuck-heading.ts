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
        const allPx = linePx + name.offsetHeight
        // A two-line name can fit the list on its own, but not below the date.
        const scrollDate =
          !!page?.clientHeight &&
          (linePx > page.clientHeight / 2 || allPx > page.clientHeight)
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

import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'

/** A heading that takes more of the screen than this hides the list below it. */
const LARGEST_SHARE = 0.25

export interface StuckHeading {
  /** The height of the line with the day and the button that closes it. */
  readonly linePx: number
  /** The title takes too much room, so it scrolls away with the list. */
  readonly isLong: boolean
  /** The part that stays at the top while the list scrolls. */
  readonly stuckPx: number
}

/** The line of a day always stays in sight, and its title stays while it is short. */
export function useStuckHeading(
  line: Readonly<Ref<HTMLElement | null>>,
  title: Readonly<Ref<HTMLElement | null>>,
): Readonly<Ref<StuckHeading>> {
  const heading = shallowRef<StuckHeading>({
    linePx: 0,
    isLong: false,
    stuckPx: 0,
  })
  let observer: ResizeObserver | undefined

  watch(
    [line, title],
    ([top, name]) => {
      observer?.disconnect()
      if (!top || !name) return
      const measure = () => {
        const linePx = top.offsetHeight
        const allPx = linePx + name.offsetHeight
        const isLong = allPx > window.innerHeight * LARGEST_SHARE
        heading.value = { linePx, isLong, stuckPx: isLong ? linePx : allPx }
      }
      measure()
      if (typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(measure)
      observer.observe(top)
      observer.observe(name)
      // A turned phone has another height.
      observer.observe(document.documentElement)
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => observer?.disconnect())
  return heading
}

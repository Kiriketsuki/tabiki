import {
  computed,
  onBeforeUnmount,
  shallowRef,
  watch,
  type ComputedRef,
  type Ref,
} from 'vue'

// Leave room for a pin when a phone turns on its side.
const SMALLEST_STRIP_PX = 48
const GAP_PX = 16

/**
 * The strip map stays below the heading of its day while the list scrolls. It is
 * as long as the list, but never longer than the space that a person sees.
 */
export function useStripSize(
  strip: Readonly<Ref<HTMLElement | null>>,
  headingPx: () => number,
): ComputedRef<{ top: string; maxHeight: string } | undefined> {
  const pagePx = shallowRef<number>()
  let observer: ResizeObserver | undefined

  watch(
    strip,
    (element) => {
      observer?.disconnect()
      const page = element?.closest('[role="tabpanel"]')
      if (!page || typeof ResizeObserver === 'undefined') return
      const measure = () => {
        pagePx.value = page.clientHeight
      }
      measure()
      observer = new ResizeObserver(measure)
      observer.observe(page)
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => observer?.disconnect())
  return computed(() => {
    if (pagePx.value === undefined) return undefined
    const free = pagePx.value - headingPx() - GAP_PX
    return {
      top: `${headingPx()}px`,
      maxHeight: `${Math.max(SMALLEST_STRIP_PX, free)}px`,
    }
  })
}

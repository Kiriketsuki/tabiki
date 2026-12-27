import { onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'

const SMALLEST_STRIP_PX = 240
const GAP_PX = 16

/**
 * The strip map stays below the heading of its day while the list scrolls. It is
 * as long as the list, but never longer than the space that a person sees.
 */
export function useStripSize(
  strip: Readonly<Ref<HTMLElement | null>>,
  heading: Readonly<Ref<HTMLElement | null>>,
): Readonly<Ref<{ top: string; maxHeight: string } | undefined>> {
  const size = shallowRef<{ top: string; maxHeight: string }>()
  let observer: ResizeObserver | undefined

  watch(
    strip,
    (element) => {
      observer?.disconnect()
      const top = heading.value
      const page = element?.closest('[role="tabpanel"]')
      if (!top || !page || typeof ResizeObserver === 'undefined') return
      const measure = () => {
        const free = page.clientHeight - top.offsetHeight - GAP_PX
        size.value = {
          top: `${top.offsetHeight}px`,
          maxHeight: `${Math.max(SMALLEST_STRIP_PX, free)}px`,
        }
      }
      measure()
      observer = new ResizeObserver(measure)
      observer.observe(top)
      observer.observe(page)
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => observer?.disconnect())
  return size
}

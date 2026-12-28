import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

/**
 * Follows `source`, but waits while a finger is on the page. So nothing moves under
 * the finger between the look and the tap.
 */
export function useNoTouch<T>(source: () => T): Readonly<Ref<T>> {
  const shown = ref(source()) as Ref<T>
  const isTouched = ref(false)
  const follow = ({ touches }: TouchEvent) => {
    isTouched.value = touches.length > 0
  }
  const EVENTS = ['touchstart', 'touchend', 'touchcancel'] as const
  onMounted(() =>
    EVENTS.forEach((name) =>
      window.addEventListener(name, follow, { passive: true }),
    ),
  )
  onUnmounted(() =>
    EVENTS.forEach((name) => window.removeEventListener(name, follow)),
  )
  watch([source, isTouched], () => {
    if (!isTouched.value) shown.value = source()
  })
  return shown
}

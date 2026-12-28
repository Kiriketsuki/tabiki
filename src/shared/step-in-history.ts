import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/**
 * Tells a guard of the router how far the person went in the history: -1 for the
 * back button, 0 for a tap on a link. The browser changes its place before the
 * guard runs, so the distance to the place of this page is the step.
 */
export function useStepInHistory(): () => number {
  const { options } = useRouter()
  const route = useRoute()
  const place = (): number => Number(options.history.state['position'] ?? 0)
  let here = place()
  watch(
    () => route.fullPath,
    () => (here = place()),
    { flush: 'post' },
  )
  return () => place() - here
}

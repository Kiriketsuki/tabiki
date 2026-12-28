import type { Router } from 'vue-router'
import { closeTopPart } from '@/shared/top-part'

/** The router puts its place back at once. A second quick step can disturb that. */
const SETTLED_AFTER_MS = 400

/**
 * A step back closes the top part of the page: a question, then its window, then the
 * page. A guard for each window does not work, because the router asks the guards in the
 * order of their creation. The window below a ticket would then close first.
 */
export function closeBeforeStepBack(router: Router): void {
  const { history } = router.options
  const place = (): number => Number(history.state['position'] ?? 0)
  let here = place()
  let timer: ReturnType<typeof setTimeout> | undefined

  function putPlaceBack(): void {
    const distance = here - place()
    if (distance !== 0) history.go(distance, false)
  }

  router.beforeEach(() => {
    clearTimeout(timer)
    // A tap on a link changes the place only after the guards.
    if (place() === here || !closeTopPart()) return true
    timer = setTimeout(putPlaceBack, SETTLED_AFTER_MS)
    return false
  })
  router.afterEach((_to, _from, failure) => {
    if (!failure) here = place()
  })
}

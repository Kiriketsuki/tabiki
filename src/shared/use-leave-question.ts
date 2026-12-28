import {
  computed,
  inject,
  nextTick,
  shallowRef,
  watch,
  type ComputedRef,
} from 'vue'
import {
  matchedRouteKey,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRoute,
  useRouter,
  type RouteLocationNormalized,
} from 'vue-router'
import { useStepInHistory } from './step-in-history'
import { openParts } from './top-part'
import { markUnsavedWords } from './unsaved-words'

/** One way out of the form. The key tells if the person takes it again. */
interface WayOut {
  readonly key: string
  /** The browser moved in its history already, and the router moves it back. */
  readonly isStep?: boolean
  readonly go: () => unknown
}

interface LeaveQuestion {
  readonly asksToLeave: ComputedRef<boolean>
  /** Closes the form at once, or asks first. */
  readonly tryClose: () => void
  readonly stay: () => Promise<void>
  readonly leave: () => void
}

interface FormOnPage {
  readonly isChanged: () => boolean
  /** While a save runs, nothing leaves. The words are then on their way. */
  readonly isSaving: () => boolean
  /** Can lead to another page, and nobody gets a second question there. */
  readonly close: () => unknown
}

/**
 * Asks "Leave without saving?" for a form. For a form on a page, the guard of the
 * router also sees each way to another page: a tap on a tab, the back button of the
 * browser and the back gesture of a phone.
 */
export function useLeaveQuestion(form: FormOnPage): LeaveQuestion {
  const wayOut = shallowRef<WayOut>()
  let isLeaving = false
  markUnsavedWords(form.isChanged)
  let opener: Element | null = null

  function mayGo(way: WayOut): boolean {
    if (isLeaving || !form.isChanged()) return true
    if (form.isSaving()) return false
    // The same way again closes only the question, and the words stay.
    if (wayOut.value?.key === way.key) {
      void stay()
      return false
    }
    if (!wayOut.value) opener = document.activeElement
    const ask = () => (wayOut.value = way)
    // The router brings the page back a moment later. Another step before that
    // would leave the page for real, so the question comes after it.
    if (way.isStep) addEventListener('popstate', ask, { once: true })
    else ask()
    return false
  }

  function guardPage(): void {
    const router = useRouter()
    const route = useRoute()
    const stepOf = useStepInHistory()
    const guard = (to: RouteLocationNormalized): boolean => {
      // "Leave" takes the same step again later.
      const steps = stepOf()
      // A step back closes the window first. The window asks by itself.
      if (steps !== 0 && openParts().length > 0) return true
      return mayGo({
        key: to.fullPath,
        isStep: steps !== 0,
        go: () => {
          isLeaving = true
          if (steps) router.go(steps)
          else void router.push(to.fullPath)
        },
      })
    }
    onBeforeRouteLeave(guard)
    onBeforeRouteUpdate(guard)
    watch(
      () => route.fullPath,
      () => (isLeaving = false),
      { flush: 'post' },
    )
  }
  // The window for a new trip belongs to the whole app, so no page can take it away.
  if (inject(matchedRouteKey, null)) guardPage()

  // A save answers the question, and so does a person who takes the change back.
  watch(
    () => form.isSaving() || !form.isChanged(),
    (isSettled) => {
      if (isSettled) wayOut.value = undefined
    },
  )

  async function close(): Promise<void> {
    isLeaving = true
    try {
      await form.close()
    } finally {
      isLeaving = false
    }
  }

  function tryClose(): void {
    if (mayGo({ key: 'close', go: close })) void close()
  }

  async function stay(): Promise<void> {
    wayOut.value = undefined
    await nextTick()
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
  }

  function leave(): void {
    const way = wayOut.value
    wayOut.value = undefined
    void way?.go()
  }

  return {
    asksToLeave: computed(() => wayOut.value !== undefined),
    tryClose,
    stay,
    leave,
  }
}

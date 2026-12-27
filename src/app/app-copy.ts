import { readonly, ref } from 'vue'
import { isPhoneApp } from '@/shared/phone-app'

/**
 * - `none`: this browser keeps no copy, for example in a private window
 * - `saving`: the first visit still downloads the app
 * - `saved`: every page opens without a signal
 */
export type AppCopy = 'none' | 'saving' | 'saved'

const TOLD_KEY = 'tabiki:told-works-without-signal'
const NOTICE_MS = 10_000

const copy = ref<AppCopy>('none')
const isNew = ref(false)

export const appCopy = readonly(copy)
/** True for ten seconds after the first save on this device. */
export const appCopyIsNew = readonly(isNew)

/** Without storage, nobody knows if the person read the line. It then stays away. */
function isFirstTime(): boolean {
  try {
    if (localStorage.getItem(TOLD_KEY)) return false
    localStorage.setItem(TOLD_KEY, '1')
    return localStorage.getItem(TOLD_KEY) !== null
  } catch {
    return false
  }
}

/** The worker becomes active only after it saved every file of the app. */
export async function watchAppCopy(
  worker: ServiceWorkerContainer | undefined = import.meta.env.PROD
    ? navigator.serviceWorker
    : undefined,
): Promise<void> {
  // A phone app holds every page from the start, so this is no news for a person.
  if (isPhoneApp()) copy.value = 'saved'
  if (!worker || isPhoneApp()) return
  copy.value = 'saving'
  await worker.ready
  copy.value = 'saved'
  if (!isFirstTime()) return
  isNew.value = true
  setTimeout(() => (isNew.value = false), NOTICE_MS)
}

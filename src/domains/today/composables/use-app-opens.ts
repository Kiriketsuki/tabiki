import { onUnmounted, readonly, ref, type Ref } from 'vue'

/** A slow phone needs this long to put another app in front. */
export const APP_OPENS_MS = 2000

/**
 * A browser does not say if a link opened an app. When an app opens, the page loses
 * the focus or goes out of sight. A page that keeps both opened nothing yet: Firefox
 * asks the person first, and the page gets no sign of that question. So the words on
 * the page must also be true while an app can still open.
 */
export function useAppOpens(): {
  readonly staysHere: Readonly<Ref<boolean>>
  readonly watchTap: () => void
  readonly forget: () => void
} {
  const staysHere = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  function forget(): void {
    clearTimeout(timer)
    window.removeEventListener('blur', forget)
    window.removeEventListener('pagehide', forget)
    document.removeEventListener('visibilitychange', forget)
    staysHere.value = false
  }

  function watchTap(): void {
    forget()
    window.addEventListener('blur', forget)
    window.addEventListener('pagehide', forget)
    document.addEventListener('visibilitychange', forget)
    // The listeners stay, because an app can still open after the message.
    timer = setTimeout(() => (staysHere.value = true), APP_OPENS_MS)
  }

  onUnmounted(forget)
  return { staysHere: readonly(staysHere), watchTap, forget }
}

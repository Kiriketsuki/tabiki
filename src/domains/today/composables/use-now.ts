import { onMounted, onUnmounted, shallowRef, watch } from 'vue'
import type { ShallowRef } from 'vue'
import { clock, clockOffset } from '@/shared/clock'

const MS_PER_MINUTE = 60_000

/**
 * The time of the shared clock, new at the start of each minute. A phone stops
 * the timer in the background, so the time is also new when the app comes back.
 * A test day moves the clock at once.
 */
export function useNow(): Readonly<ShallowRef<Date>> {
  const now = shallowRef(clock.now())
  let timer: ReturnType<typeof setTimeout> | undefined

  function update(): void {
    clearTimeout(timer)
    now.value = clock.now()
    timer = setTimeout(
      update,
      MS_PER_MINUTE - (now.value.getTime() % MS_PER_MINUTE),
    )
  }
  function updateWhenVisible(): void {
    if (document.visibilityState === 'visible') update()
  }

  watch(clockOffset, update, { flush: 'sync' })
  onMounted(() => {
    update()
    document.addEventListener('visibilitychange', updateWhenVisible)
  })
  onUnmounted(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', updateWhenVisible)
  })
  return now
}

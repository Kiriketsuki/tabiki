import { ref, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'

export function useTabDirection() {
  const transitionName = ref<string>('none')
  const router = useRouter()

  // The name changes together with the page, so the old page never moves.
  const removeGuard = router.afterEach((to, from) => {
    const toIndex = (to.meta.tabIndex as number) ?? -1
    const fromIndex = (from.meta.tabIndex as number) ?? -1

    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
      transitionName.value = 'none'
    } else if (toIndex > fromIndex) {
      transitionName.value = 'slide-left'
    } else {
      transitionName.value = 'slide-right'
    }
  })

  onUnmounted(removeGuard)

  return { transitionName }
}

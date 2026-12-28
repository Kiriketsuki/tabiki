import { inject, onMounted, onUnmounted, type InjectionKey } from 'vue'

/** Each field that can hold a text which is no date or no time. */
export const FORM_CHECKS: InjectionKey<Set<() => boolean>> =
  Symbol('form-checks')

/** The form asks the check before a save. False keeps the form open. */
export function useFormCheck(check: () => boolean): void {
  const checks = inject(FORM_CHECKS, undefined)
  onMounted(() => checks?.add(check))
  onUnmounted(() => checks?.delete(check))
}

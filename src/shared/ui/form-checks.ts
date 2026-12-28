import {
  inject,
  onMounted,
  onUnmounted,
  provide,
  shallowReactive,
  type InjectionKey,
} from 'vue'

/** A field that can hold a text which is no date or no time. */
interface FieldCheck {
  /** The form asks before a save. False keeps the form open. */
  readonly isUsable: () => boolean
  /** The person typed something that the form does not know yet. */
  readonly hasTyped: () => boolean
}

const FORM_CHECKS: InjectionKey<Set<FieldCheck>> = Symbol('form-checks')

/** Lets a form ask all its fields, also the ones deep inside another part. */
export function provideFormChecks(): FieldCheck {
  const checks = shallowReactive(new Set<FieldCheck>())
  provide(FORM_CHECKS, checks)
  return {
    // Each check reads its field, so ask them all and not only the first one.
    isUsable: () =>
      ![...checks].map(({ isUsable }) => isUsable()).includes(false),
    hasTyped: () => [...checks].some(({ hasTyped }) => hasTyped()),
  }
}

export function useFormCheck(check: FieldCheck): void {
  const checks = inject(FORM_CHECKS, undefined)
  onMounted(() => checks?.add(check))
  onUnmounted(() => checks?.delete(check))
}

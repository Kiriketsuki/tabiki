import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

const READ_ONLY_KEY: InjectionKey<Readonly<Ref<boolean>>> =
  Symbol('tripReadOnly')

/** A page of a trip calls this once for all components below it. */
export function provideTripReadOnly(readOnly: Readonly<Ref<boolean>>): void {
  provide(READ_ONLY_KEY, readOnly)
}

/**
 * True for a trip that this phone follows through a link. Each component hides its
 * edit controls then. The database refuses the change in any case.
 */
export function useTripReadOnly(): Readonly<Ref<boolean>> {
  return inject(READ_ONLY_KEY, () => ref(false), true)
}

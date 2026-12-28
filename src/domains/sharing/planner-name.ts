import { inject, provide, ref, type InjectionKey, type Ref } from 'vue'

export const MAX_NAME = 40
/** The field of the trip in the shared copy. */
export const NAME_FIELD = 'planner_name'

/** One short line, also when the text comes from a copy of another person. */
export const cleanName = (text: unknown): string =>
  typeof text === 'string'
    ? text.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim()
    : ''

const NAME_KEY: InjectionKey<Readonly<Ref<string>>> = Symbol('plannerName')

/** A page of a trip from a link calls this once for all components below it. */
export function providePlannerName(name: Readonly<Ref<string>>): void {
  provide(NAME_KEY, name)
}

/** The name that the planner chose for the group. Empty without one. */
export function usePlannerName(): Readonly<Ref<string>> {
  return inject(NAME_KEY, () => ref(''), true)
}

import type { InjectionKey } from 'vue'
import type { RouteLocationRaw } from 'vue-router'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'

export const DB_KEY: InjectionKey<ISqliteAdapter> = Symbol('db')
export const TRIP_ACTIONS_KEY: InjectionKey<{
  /** The focus goes back to the opener when the form closes. */
  newTrip: (opener?: EventTarget | null) => void
  importPage: RouteLocationRaw
}> = Symbol('tripActions')
export const FIND_EXISTING_TRIP_KEY: InjectionKey<
  (slug: string) => Promise<FullTrip | null>
> = Symbol('findExistingTrip')
export const EXISTS_BY_SLUG_KEY: InjectionKey<
  (slug: string) => Promise<boolean>
> = Symbol('existsBySlug')

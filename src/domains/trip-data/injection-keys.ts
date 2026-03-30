import type { InjectionKey } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'

export const DB_KEY: InjectionKey<ISqliteAdapter> = Symbol('db')
export const FIND_EXISTING_TRIP_KEY: InjectionKey<
  (slug: string) => Promise<FullTrip | null>
> = Symbol('findExistingTrip')
export const EXISTS_BY_SLUG_KEY: InjectionKey<
  (slug: string) => Promise<boolean>
> = Symbol('existsBySlug')

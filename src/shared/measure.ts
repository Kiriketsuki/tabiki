import type { ISqliteAdapter } from './db/SqliteAdapter'

// Unit tests and development use these types. The normal build drops the calls before Vue.
export type Step =
  | 'start'
  | 'database.open'
  | 'import'
  | 'save'
  | 'map.ready'
  | 'flight.ready'
  | 'page.missing'

export type Finish = (failed?: boolean) => void
export const measure: ((step: Step) => Finish) | undefined = undefined
export const traceWrites: ((db: ISqliteAdapter) => void) | undefined = undefined

// Only the measurement build replaces this constant with a tracer.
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
